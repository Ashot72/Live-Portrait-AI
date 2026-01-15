"use client";

import { useCallback, useState } from "react";
import styles from "./VideoPlayer.module.css";

interface VideoPlayerProps {
  videoUrl: string | null;
  isLoading?: boolean;
  progressStatus?: string;
  progressLogs?: string[];
  progressPercentage?: number;
  onDelete?: () => void;
  onVideoLoaded?: () => void;
}

export default function VideoPlayer({ 
  videoUrl, 
  isLoading, 
  progressStatus,
  progressLogs = [],
  progressPercentage = 0,
  onDelete,
  onVideoLoaded
}: VideoPlayerProps) {
  const [isDownloading, setIsDownloading] = useState(false);

  const handleDownloadVideo = useCallback(async () => {
    if (!videoUrl) return;

    setIsDownloading(true);

    try {
      // Fetch video as blob to force download
      const response = await fetch(videoUrl);
      if (!response.ok) {
        throw new Error('Failed to fetch video');
      }
      const blob = await response.blob();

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
      link.download = `generated-video-${Date.now()}.${extension}`;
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
  }, [videoUrl]);

  const handleDeleteVideo = useCallback(() => {
    if (window.confirm("Are you sure you want to delete this video? This action cannot be undone.")) {
      if (onDelete) {
        onDelete();
      }
    }
  }, [onDelete]);
  if (isLoading) {
    // Show loader if we have a percentage > 0, or if status indicates progress
    const statusUpper = progressStatus?.toUpperCase() || "";
    const shouldShowLoader = progressPercentage > 0 || 
      (statusUpper.includes("IN_PROGRESS") || 
       statusUpper.includes("PROCESSING") || 
       progressStatus?.includes("Processing") ||
       progressStatus?.includes("Queued"));
    
    const safeProgress = Number.isFinite(progressPercentage)
      ? Math.max(0, Math.min(100, Math.round(progressPercentage)))
      : 0;

    const displayPercentage = shouldShowLoader ? safeProgress : 0;
    
    return (
      <div className={styles.videoContainer}>
        {/* Render video element hidden so it can load and trigger onVideoLoaded */}
        {videoUrl && (
          <video 
            src={videoUrl} 
            style={{ display: 'none' }}
            onLoadedData={onVideoLoaded}
          />
        )}
        <div className={styles.loadingState}>
          <div className={styles.loadingContent}>
            {shouldShowLoader ? (
              <>
                <div className={styles.circularProgressContainer}>
                  <svg className={styles.circularProgress} viewBox="0 0 120 120">
                    <circle
                      className={styles.circularProgressBackground}
                      cx="60"
                      cy="60"
                      r="54"
                      fill="none"
                      strokeWidth="8"
                    />
                    <circle
                      className={styles.circularProgressFill}
                      cx="60"
                      cy="60"
                      r="54"
                      fill="none"
                      strokeWidth="8"
                      strokeDasharray={`${2 * Math.PI * 54}`}
                      strokeDashoffset={`${2 * Math.PI * 54 * (1 - displayPercentage / 100)}`}
                    />
                  </svg>
                  <div className={styles.percentageText}>
                    {`${displayPercentage}%`}
                  </div>
                </div>
                <p className={styles.statusText}>{progressStatus || "Generating video..."}</p>
              </>
            ) : (
              <p className={styles.statusText}>{progressStatus || "Generating video..."}</p>
            )}
            {progressLogs.length > 0 && (
              <div className={styles.logsContainer}>
                <div className={styles.logsScroll}>
                  {progressLogs.slice(-5).map((log, index) => (
                    <div key={index} className={styles.logItem}>
                      {log}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!videoUrl) {
    return null;
  }

  return (
    <div className={styles.videoContainer}>
      <div className={styles.videoWrapper}>
        <video 
          src={videoUrl} 
          controls 
          className={styles.videoPlayer} 
          autoPlay 
          loop 
          onLoadedData={onVideoLoaded}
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
    </div>
  );
}
