"use client";

import { useState, useEffect } from "react";
import CameraRecorder from "@/components/CameraRecorder";
import ImageUploader from "@/components/ImageUploader";
import VideoPlayer from "@/components/VideoPlayer";
import styles from "./page.module.css";

const STORAGE_KEYS = {
  ORIGINAL_VIDEO: "livePortrait_originalVideo",
  CHARACTER_IMAGE: "livePortrait_characterImage",
  GENERATED_VIDEO: "livePortrait_generatedVideo",
};

export default function Home() {
  const [originalVideoUrl, setOriginalVideoUrl] = useState<string>("");
  const [characterImageUrl, setCharacterImageUrl] = useState<string>("");
  const [generatedVideoUrl, setGeneratedVideoUrl] = useState<string | null>(
    null
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [showVideo, setShowVideo] = useState(false);
  const [progressStatus, setProgressStatus] = useState<string>("");
  const [progressLogs, setProgressLogs] = useState<string[]>([]);
  const [progressPercentage, setProgressPercentage] = useState<number>(0);

  // Load from localStorage on mount
  useEffect(() => {
    const storedVideo = localStorage.getItem(STORAGE_KEYS.ORIGINAL_VIDEO);
    const storedImage = localStorage.getItem(STORAGE_KEYS.CHARACTER_IMAGE);
    const storedGenerated = localStorage.getItem(STORAGE_KEYS.GENERATED_VIDEO);

    if (storedVideo) setOriginalVideoUrl(storedVideo);
    if (storedImage) setCharacterImageUrl(storedImage);
    if (storedGenerated) {
      setGeneratedVideoUrl(storedGenerated);
      setShowVideo(true);
    }
  }, []);

  // Save to localStorage when values change
  useEffect(() => {
    if (originalVideoUrl) {
      localStorage.setItem(STORAGE_KEYS.ORIGINAL_VIDEO, originalVideoUrl);
      console.log("Fal.ai blob URL (Original Video) saved to localStorage:", originalVideoUrl);
    }
  }, [originalVideoUrl]);

  useEffect(() => {
    if (characterImageUrl) {
      localStorage.setItem(STORAGE_KEYS.CHARACTER_IMAGE, characterImageUrl);
      console.log("Fal.ai blob URL (Character Image) saved to localStorage:", characterImageUrl);
    }
  }, [characterImageUrl]);

  useEffect(() => {
    if (generatedVideoUrl) {
      localStorage.setItem(STORAGE_KEYS.GENERATED_VIDEO, generatedVideoUrl);
      console.log("Fal.ai blob URL (Generated Video) saved to localStorage:", generatedVideoUrl);
    }
  }, [generatedVideoUrl]);

  const handleVideoRecorded = (url: string) => {
    setOriginalVideoUrl(url);
    if (!url) {
      // If empty string, remove from localStorage
      localStorage.removeItem(STORAGE_KEYS.ORIGINAL_VIDEO);
    }
  };

  const handleImageUploaded = (url: string) => {
    setCharacterImageUrl(url);
    if (!url) {
      // If empty string, remove from localStorage
      localStorage.removeItem(STORAGE_KEYS.CHARACTER_IMAGE);
    }
    // Reset video display when new image is uploaded
    setShowVideo(false);
    setGeneratedVideoUrl(null);
  };

  const handleGeneratedVideoDeleted = () => {
    setGeneratedVideoUrl(null);
    setShowVideo(false);
    localStorage.removeItem(STORAGE_KEYS.GENERATED_VIDEO);
  };

  const handleVideoLoaded = () => {
    // Video is now loaded and ready, hide the loader
    setIsGenerating(false);
  };

  const handleGenerate = async () => {
    if (!originalVideoUrl || !characterImageUrl) {
      alert("Please record a video and upload a character image first");
      return;
    }

    setIsGenerating(true);
    setShowVideo(true);
    setProgressStatus("Initializing...");
    setProgressLogs([]);
    setProgressPercentage(0);

    try {
      // Use fetch with streaming for SSE
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          characterImageUrl,
          videoUrl: originalVideoUrl,
        }),
      });

      if (!response.ok) {
        throw new Error("Failed to start generation");
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) {
        throw new Error("No response body");
      }

      // Buffer for handling SSE lines that are split across chunks
      let buffer = "";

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

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          // Skip empty lines
          if (!line.trim()) continue;
          
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6));
              
              if (data.type === "progress") {
                // Handle queue position
                if (data.queuePosition !== undefined && data.queuePosition !== null) {
                  setProgressStatus(`Queued (position: ${data.queuePosition})`);
                  setProgressPercentage(0);
                } 
                // Handle progress value (can be 0-1 or 0-100)
                else if (data.progress !== undefined && data.progress !== null) {
                  // Progress is sent as 0-1 range, convert to 0-100
                  const progressValue = Number(data.progress);
                  const percentage = Math.max(0, Math.min(100, Math.round(progressValue * 100)));
                  setProgressPercentage(percentage);
                  const normalizedStatus = normalizeStatus(data.status);
                  setProgressStatus(normalizedStatus || `Processing: ${percentage}%`);
                } 
                // Fallback: update status but keep current progress
                else {
                  const normalizedStatus = normalizeStatus(data.status);
                  setProgressStatus(normalizedStatus);
                }
                
                // Update logs if provided
                if (data.logs && Array.isArray(data.logs) && data.logs.length > 0) {
                  setProgressLogs((prev) => [...prev, ...data.logs]);
                }
              } else if (data.type === "complete") {
                // Immediately show 100% and "Completed" status
                setProgressPercentage(100);
                setProgressStatus("Completed");
                setGeneratedVideoUrl(data.videoUrl);
                // Keep isGenerating true until video is actually loaded
                // VideoPlayer will call onVideoLoaded when ready
              } else if (data.type === "error") {
                throw new Error(data.error || "Generation failed");
              }
            } catch (e) {
              // Skip invalid JSON - log for debugging
              console.warn("Failed to parse SSE data:", line, e);
            }
          }
        }
      }
    } catch (error: any) {
      console.error("Generation error:", error);
      alert(`Failed to generate video: ${error.message}`);
      setShowVideo(false);
      setIsGenerating(false);
      setProgressStatus("");
      setProgressLogs([]);
      setProgressPercentage(0);
    }
  };

  const canGenerate = originalVideoUrl && characterImageUrl && !isGenerating && !generatedVideoUrl;

  return (
    <main className={styles.mainContainer}>
      <div className={styles.header}>
        <h1>Live Portrait Generator</h1>
        <p>Record your face movements and generate a character video</p>
      </div>

      <div className={styles.contentGrid}>
        <div className={styles.leftPanel}>
          <h2>Camera</h2>
          <CameraRecorder
            onVideoRecorded={handleVideoRecorded}
            initialVideoUrl={originalVideoUrl}
          />
        </div>

        <div className={styles.rightPanel}>
          <h2>Character</h2>
          {showVideo && (generatedVideoUrl || isGenerating) ? (
            <VideoPlayer
              videoUrl={generatedVideoUrl}
              isLoading={isGenerating}
              progressStatus={progressStatus}
              progressLogs={progressLogs}
              progressPercentage={progressPercentage}
              onDelete={handleGeneratedVideoDeleted}
              onVideoLoaded={handleVideoLoaded}
            />
          ) : (
            <ImageUploader
              onImageUploaded={handleImageUploaded}
              initialImageUrl={characterImageUrl}
            />
          )}
        </div>
      </div>

      <div className={styles.generateSection}>
        <button
          onClick={handleGenerate}
          disabled={!canGenerate}
          className={styles.generateButton}
        >
          <span className={styles.buttonIcon}>
            {isGenerating ? "⏳" : "✨"}
          </span>
          {isGenerating ? "Generating..." : "Generate Video"}
        </button>
      </div>
    </main>
  );
}
