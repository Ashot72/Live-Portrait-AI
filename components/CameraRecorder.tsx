"use client";

import { useRef, useState, useCallback, useEffect } from "react";
import Webcam from "react-webcam";
import styles from "./CameraRecorder.module.css";

interface CameraRecorderProps {
  onVideoRecorded: (videoUrl: string) => void;
  initialVideoUrl?: string;
}

export default function CameraRecorder({
  onVideoRecorded,
  initialVideoUrl,
}: CameraRecorderProps) {
  const webcamRef = useRef<Webcam>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const [isCameraOn, setIsCameraOn] = useState(false);
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [localBlobUrl, setLocalBlobUrl] = useState<string | null>(null);
  const [uploadedVideoUrl, setUploadedVideoUrl] = useState<string | null>(
    initialVideoUrl || null
  );

  // Update uploadedVideoUrl when initialVideoUrl changes (from localStorage)
  useEffect(() => {
    if (initialVideoUrl) {
      setUploadedVideoUrl(initialVideoUrl);
      setIsCameraOn(false); // Turn off camera if video exists
    }
  }, [initialVideoUrl]);

  // Helper function to get supported MIME type (preferring MP4)
  const getSupportedMimeType = useCallback(() => {
    const types = [
      "video/mp4",
      "video/mp4;codecs=h264",
      "video/webm;codecs=vp9",
      "video/webm;codecs=vp8",
      "video/webm",
    ];

    for (const type of types) {
      if (MediaRecorder.isTypeSupported(type)) {
        return type;
      }
    }
    return "video/webm"; // Fallback
  }, []);

  const enableCamera = useCallback(() => {
    setIsCameraOn(true);
    setIsCameraReady(false); // Reset ready state when enabling
    setLocalBlobUrl(null); // Hide local video when enabling camera
  }, []);

  const disableCamera = useCallback(() => {
    setIsCameraOn(false);
    setIsCameraReady(false);
    setIsRecording(false);
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
    }
  }, [isRecording]);

  // Callback when camera stream is ready
  const handleUserMedia = useCallback(() => {
    setIsCameraReady(true);
  }, []);

  // Callback when camera stream fails
  const handleUserMediaError = useCallback((error: string | DOMException) => {
    console.error("Camera error:", error);
    setIsCameraReady(false);
    alert("Failed to access camera. Please check permissions.");
  }, []);

  const startRecording = useCallback(() => {
    // Wait a bit for stream to be available, or check if ready
    if (!isCameraReady || !webcamRef.current?.stream) {
      // Try to get stream with a small delay
      setTimeout(() => {
        if (!webcamRef.current?.stream) {
          alert("Camera not ready. Please wait a moment and try again.");
        }
      }, 100);
      return;
    }

    // Get video-only stream (no audio tracks)
    const videoStream = webcamRef.current.stream;
    const videoTracks = videoStream.getVideoTracks();
    
    // Create a new stream with only video tracks (no audio)
    const videoOnlyStream = new MediaStream(videoTracks);

    const mimeType = getSupportedMimeType();
    const isMP4 = mimeType.includes("mp4");

    const mediaRecorder = new MediaRecorder(videoOnlyStream, {
      mimeType: mimeType,
    });

    const chunks: Blob[] = [];

    mediaRecorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        chunks.push(event.data);
      }
    };

    mediaRecorder.onstop = async () => {
      const blobType = isMP4 ? "video/mp4" : "video/webm";
      const blob = new Blob(chunks, { type: blobType });
      const url = URL.createObjectURL(blob);
      setLocalBlobUrl(url); // Show local video temporarily
      setIsUploading(true);
      setIsCameraOn(false); // Turn off camera after recording stops

      try {
        // Upload to Fal.ai storage
        const formData = new FormData();
        const fileName = isMP4 ? "recorded-video.mp4" : "recorded-video.webm";
        formData.append("file", blob, fileName);

        const response = await fetch("/api/upload", {
          method: "POST",
          body: formData,
        });

        if (!response.ok) {
          const errorData = await response.json().catch(() => ({ error: "Unknown error" }));
          const errorMessage = errorData.error || errorData.details || "Failed to upload video";
          console.error("Upload error details:", errorData);
          throw new Error(errorMessage);
        }

        const data = await response.json();
        if (!data.url) {
          throw new Error("No URL returned from upload");
        }
        
        // Set uploaded video URL and notify parent
        setUploadedVideoUrl(data.url);
        onVideoRecorded(data.url);
        
        // Clean up local blob URL after a short delay
        setTimeout(() => {
          if (url.startsWith('blob:')) {
            URL.revokeObjectURL(url);
          }
          setLocalBlobUrl(null);
        }, 1000);
      } catch (error) {
        console.error("Error uploading video:", error);
        alert("Failed to upload video. Please try again.");
        // Clean up on error
        if (url.startsWith('blob:')) {
          URL.revokeObjectURL(url);
        }
        setLocalBlobUrl(null);
      } finally {
        setIsUploading(false);
      }
    };

    mediaRecorderRef.current = mediaRecorder;
    mediaRecorder.start();
    setIsRecording(true);
  }, [onVideoRecorded, getSupportedMimeType, isCameraReady]);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  }, [isRecording]);

  const handleDeleteVideo = useCallback(() => {
    if (window.confirm("Are you sure you want to delete this video? This action cannot be undone.")) {
      setUploadedVideoUrl(null);
      setLocalBlobUrl(null);
      onVideoRecorded("");
    }
  }, [onVideoRecorded]);

  const handleDownloadVideo = useCallback(async () => {
    const videoUrl = uploadedVideoUrl || localBlobUrl;
    if (!videoUrl) return;

    setIsDownloading(true);

    try {
      let blob: Blob;
      
      // If it's already a blob URL, convert it to a blob
      if (videoUrl.startsWith('blob:')) {
        const response = await fetch(videoUrl);
        blob = await response.blob();
      } else {
        // For remote URLs, fetch as blob to force download
        const response = await fetch(videoUrl);
        if (!response.ok) {
          throw new Error('Failed to fetch video');
        }
        blob = await response.blob();
      }

      // Create object URL from blob
      const blobUrl = URL.createObjectURL(blob);
      
      // Determine file extension from blob type or URL
      let extension = 'mp4';
      if (blob.type.includes('webm')) {
        extension = 'webm';
      } else if (videoUrl.includes('webm')) {
        extension = 'webm';
      }

      // Create a temporary anchor element to trigger download
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = `recorded-video-${Date.now()}.${extension}`;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      // Clean up the blob URL after a short delay
      setTimeout(() => {
        URL.revokeObjectURL(blobUrl);
        setIsDownloading(false);
      }, 100);
    } catch (error) {
      console.error("Error downloading video:", error);
      alert("Failed to download video. Please try again.");
      setIsDownloading(false);
    }
  }, [uploadedVideoUrl, localBlobUrl]);

  // Determine which video to show (prioritize uploaded URL, then local blob)
  const videoUrlToShow = uploadedVideoUrl || localBlobUrl;

  return (
    <div className={styles.cameraContainer}>
      <div className={styles.cameraWrapper}>
        {videoUrlToShow && !isCameraOn ? (
          <div className={styles.videoWrapper}>
            <video
              src={videoUrlToShow}
              controls
              className={styles.cameraVideo}
              autoPlay
              loop
            />
            <div className={styles.videoActions}>
              <button
                onClick={handleDownloadVideo}
                disabled={isDownloading}
                className={styles.downloadButton}
                aria-label="Download video"
              >
                {isDownloading ? (
                  <span className={styles.downloadSpinner}>⏳</span>
                ) : (
                  <span className={styles.downloadIcon}>
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <path d="M8 12L3 7H6V2H10V7H13L8 12Z" fill="currentColor"/>
                    </svg>
                  </span>
                )}
              </button>
              <button
                onClick={handleDeleteVideo}
                disabled={isDownloading}
                className={styles.deleteButton}
                aria-label="Delete video"
              >
                <span className={styles.deleteIcon}>🗑️</span>
              </button>
            </div>
            {isDownloading && (
              <div className={styles.downloadIndicator}>
                <span className={styles.downloadText}>Downloading...</span>
              </div>
            )}
          </div>
        ) : !isCameraOn ? (
          <div className={styles.cameraPlaceholder}>
            <div className={styles.placeholderIcon}>📷</div>
            <p className={styles.placeholderText}>Camera is off</p>
            <p className={styles.placeholderSubtext}>Click "Enable Camera" to start</p>
          </div>
        ) : (
          <Webcam
            audio={false}
            ref={webcamRef}
            screenshotFormat="image/jpeg"
            videoConstraints={{
              width: 640,
              height: 480,
              facingMode: "user",
            }}
            onUserMedia={handleUserMedia}
            onUserMediaError={handleUserMediaError}
            className={styles.cameraVideo}
          />
        )}
        {isRecording && (
          <div className={styles.recordingIndicator}>
            <span className={styles.recordingDot}></span>
            <span>Recording...</span>
          </div>
        )}
      </div>
      <div className={styles.cameraControls}>
        {!isCameraOn ? (
          <button onClick={enableCamera} className={styles.enableButton}>
            <span className={styles.buttonIcon}>📹</span>
            {videoUrlToShow ? "Record New Video" : "Enable Camera"}
          </button>
        ) : !isRecording ? (
          <>
            <button
              onClick={startRecording}
              disabled={isUploading || !isCameraReady}
              className={styles.recordButton}
            >
              <span className={styles.buttonIcon}>●</span>
              {isUploading ? "Uploading..." : !isCameraReady ? "Initializing Camera..." : "Start Recording"}
            </button>
            <button onClick={disableCamera} className={styles.disableButton}>
              <span className={styles.buttonIcon}>⏸</span>
              Turn Off Camera
            </button>
          </>
        ) : (
          <button onClick={stopRecording} className={styles.stopButton}>
            <span className={styles.buttonIcon}>⏹</span>
            Stop Recording
          </button>
        )}
      </div>
    </div>
  );
}
