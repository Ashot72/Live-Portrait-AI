import { NextRequest } from "next/server";
import { fal } from "@fal-ai/client";

// Configure Fal.ai client
fal.config({
  credentials: process.env.FAL_KEY,
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { characterImageUrl, videoUrl: inputVideoUrl } = body;

    if (!characterImageUrl || !inputVideoUrl) {
      return new Response(
        JSON.stringify({ error: "Missing characterImageUrl or videoUrl" }),
        {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    // Create a ReadableStream for Server-Sent Events
    const stream = new ReadableStream({
      async start(controller) {
        const encoder = new TextEncoder();
        let progressInterval: NodeJS.Timeout | null = null;
        let currentProgress = 0;

        const sendEvent = (data: any) => {
          const message = `data: ${JSON.stringify(data)}\n\n`;
          controller.enqueue(encoder.encode(message));
        };

        // Helper function to normalize status messages
        const normalizeStatus = (status: string | undefined): string => {
          if (!status) return "Processing...";
          const statusUpper = status.toUpperCase();
          
          // Convert IN_PROGRESS to Processing...
          if (statusUpper.includes("IN_PROGRESS")) {
            return "Processing...";
          }
          
          // Convert COMPLETED to Completed
          if (statusUpper.includes("COMPLETED")) {
            return "Completed";
          }
          
          // Return original status if it's something else
          return status;
        };

        const sendProgress = (progress: number, status?: string, logs?: string[]) => {
          currentProgress = Math.max(currentProgress, Math.min(progress, 95)); // Cap at 95% until complete
          sendEvent({
            type: "progress",
            progress: currentProgress / 100, // Send as 0-1 range
            status: normalizeStatus(status),
            logs: logs || [],
          });
        };

        try {
          // Send initial progress
          sendProgress(5, "Initializing...");

          // Start progress simulation to ensure progress updates
          progressInterval = setInterval(() => {
            if (currentProgress < 85) {
              sendProgress(currentProgress + 2, "Processing...");
            }
          }, 2000);

          // Generate video using Fal.ai live-portrait
          const result = await fal.subscribe("fal-ai/live-portrait", {
            input: {
              image_url: characterImageUrl,
              video_url: inputVideoUrl,
              flag_lip_zero: true,
              flag_stitching: true,
              flag_relative: true,
              flag_pasteback: true,
              flag_do_crop: true,
              flag_do_rot: true,
              dsize: 512,
              scale: 2.3,
              vy_ratio: -0.125,
              batch_size: 32,
            },
            onQueueUpdate: (update: any) => {
              // Safely extract logs if they exist
              const logs = update.logs && Array.isArray(update.logs) 
                ? update.logs.filter((log: any) => typeof log === 'string')
                : [];

              // Handle queue position
              if (update.queue_position) {
                sendProgress(0, `Queued (position: ${update.queue_position})`, logs);
                return;
              }

              // If API provides progress, use it
              if (update.progress !== undefined && update.progress !== null) {
                const apiProgress = Math.round(Number(update.progress) * 100);
                sendProgress(apiProgress, update.status, logs);
                return;
              }

              // Estimate progress based on logs and status
              const statusUpper = update.status ? update.status.toUpperCase() : "";
              if (statusUpper.includes("IN_PROGRESS") && logs.length > 0) {
                // Estimate progress based on log count (more logs = more progress)
                const estimatedProgress = Math.min(10 + logs.length * 5, 90);
                sendProgress(estimatedProgress, update.status, logs);
              } else if (update.status) {
                // If we have a status but no progress, estimate based on status
                let estimatedProgress = currentProgress;
                
                if (statusUpper.includes("QUEUED")) {
                  estimatedProgress = 0;
                } else if (statusUpper.includes("IN_PROGRESS")) {
                  estimatedProgress = Math.max(currentProgress, 15);
                } else if (statusUpper.includes("PROCESSING")) {
                  estimatedProgress = Math.max(currentProgress, 30);
                }
                
                sendProgress(estimatedProgress, update.status, logs);
              } else {
                // Just update logs if we have them
                if (logs.length > 0) {
                  sendProgress(currentProgress, "Processing...", logs);
                }
              }
            },
            logs: true,
            pollInterval: 1000,
          }) as any;

          // Clear progress interval
          if (progressInterval) {
            clearInterval(progressInterval);
            progressInterval = null;
          }

          // Log the result structure for debugging
          console.log("Fal.ai result structure:", JSON.stringify(result, null, 2));
          if (result?.requestId) {
            console.log("Request ID:", result.requestId);
          }

          // Handle the expected result structure:
          // {
          //   "data": {
          //     "video": {
          //       "url": "https://fal.media/files/...",
          //       "content_type": "video/mp4",
          //       "file_name": "animated.mp4",
          //       "file_size": 12345
          //     }
          //   },
          //   "requestId": "abc-123-your-request-id"
          // }
          let generatedVideoUrl: string | null = null;
          
          if (result?.data?.video?.url) {
            generatedVideoUrl = result.data.video.url;
            console.log("Video metadata:", {
              contentType: result.data.video.content_type,
              fileName: result.data.video.file_name,
              fileSize: result.data.video.file_size,
            });
          } else {
            console.error("No video URL found in result. Result keys:", Object.keys(result || {}));
            if (result?.data) {
              console.error("Data keys:", Object.keys(result.data || {}));
            }
          }

          if (generatedVideoUrl) {
            sendEvent({
              type: "complete",
              videoUrl: generatedVideoUrl,
            });
          } else {
            sendEvent({
              type: "error",
              error: "No video URL in generation result",
            });
          }
        } catch (error: any) {
          console.error("Generation error:", error);
          sendEvent({
            type: "error",
            error: error.message || "Internal server error",
          });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  } catch (error: any) {
    console.error("API error:", error);
    return new Response(
      JSON.stringify({ error: error.message || "Internal server error" }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }
    );
  }
}
