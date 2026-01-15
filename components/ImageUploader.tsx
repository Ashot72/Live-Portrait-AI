"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import styles from "./ImageUploader.module.css";

interface ImageUploaderProps {
  onImageUploaded: (imageUrl: string) => void;
  initialImageUrl?: string;
}

export default function ImageUploader({
  onImageUploaded,
  initialImageUrl,
}: ImageUploaderProps) {
  const [isUploading, setIsUploading] = useState(false);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string | null>(
    initialImageUrl || null
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Update uploadedImageUrl when initialImageUrl changes (from localStorage)
  useEffect(() => {
    if (initialImageUrl) {
      setUploadedImageUrl(initialImageUrl);
    }
  }, [initialImageUrl]);

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    // Validate file type
    if (!file.type.startsWith("image/")) {
      alert("Please select an image file");
      return;
    }

    // Show preview
    const localUrl = URL.createObjectURL(file);
    setLocalPreviewUrl(localUrl);
    setIsUploading(true);

    try {
      // Upload to Fal.ai storage
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: "Unknown error" }));
        const errorMessage = errorData.error || errorData.details || "Failed to upload image";
        console.error("Upload error details:", errorData);
        throw new Error(errorMessage);
      }

      const data = await response.json();
      if (!data.url) {
        throw new Error("No URL returned from upload");
      }

      // Set uploaded image URL and notify parent
      setUploadedImageUrl(data.url);
      onImageUploaded(data.url);

      // Clean up local preview URL after a short delay
      setTimeout(() => {
        if (localUrl.startsWith('blob:')) {
          URL.revokeObjectURL(localUrl);
        }
        setLocalPreviewUrl(null);
      }, 1000);
    } catch (error) {
      console.error("Error uploading image:", error);
      alert(`Failed to upload image: ${error instanceof Error ? error.message : "Please try again."}`);
      // Clean up on error
      if (localUrl.startsWith('blob:')) {
        URL.revokeObjectURL(localUrl);
      }
      setLocalPreviewUrl(null);
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteImage = useCallback(() => {
    if (window.confirm("Are you sure you want to delete this image? This action cannot be undone.")) {
      setUploadedImageUrl(null);
      setLocalPreviewUrl(null);
      onImageUploaded("");
    }
  }, [onImageUploaded]);

  const handleDownloadImage = useCallback(async () => {
    const imageUrl = uploadedImageUrl || localPreviewUrl;
    if (!imageUrl) return;

    try {
      let blob: Blob;
      
      // If it's already a blob URL, convert it to a blob
      if (imageUrl.startsWith('blob:')) {
        const response = await fetch(imageUrl);
        blob = await response.blob();
      } else {
        // For remote URLs, fetch as blob to force download
        const response = await fetch(imageUrl);
        if (!response.ok) {
          throw new Error('Failed to fetch image');
        }
        blob = await response.blob();
      }

      // Create object URL from blob
      const blobUrl = URL.createObjectURL(blob);
      
      // Determine file extension from blob type or URL
      let extension = 'png';
      if (blob.type.includes('jpeg') || blob.type.includes('jpg')) {
        extension = 'jpg';
      } else if (blob.type.includes('png')) {
        extension = 'png';
      } else if (blob.type.includes('webp')) {
        extension = 'webp';
      }

      // Create a temporary anchor element to trigger download
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = `character-image-${Date.now()}.${extension}`;
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      // Clean up the blob URL after a short delay
      setTimeout(() => {
        URL.revokeObjectURL(blobUrl);
      }, 100);
    } catch (error) {
      console.error("Error downloading image:", error);
      alert("Failed to download image. Please try again.");
    }
  }, [uploadedImageUrl, localPreviewUrl]);

  // Determine which image to show (prioritize uploaded URL, then local preview)
  const imageUrlToShow = uploadedImageUrl || localPreviewUrl;

  return (
    <div className={styles.imageUploader}>
      <div className={styles.imagePreviewWrapper}>
        {imageUrlToShow ? (
          <div className={styles.imageWrapper}>
            <img src={imageUrlToShow} alt="Character" className={styles.previewImage} />
            <div className={styles.imageActions}>
              <button
                onClick={handleDownloadImage}
                className={styles.downloadButton}
                aria-label="Download image"
              >
                <span className={styles.downloadIcon}>
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M8 12L3 7H6V2H10V7H13L8 12Z" fill="currentColor"/>
                  </svg>
                </span>
              </button>
              <button
                onClick={handleDeleteImage}
                className={styles.deleteButton}
                aria-label="Delete image"
              >
                <span className={styles.deleteIcon}>🗑️</span>
              </button>
            </div>
          </div>
        ) : (
          <div className={styles.placeholder}>
            <div className={styles.placeholderIcon}>🖼️</div>
            <p className={styles.placeholderText}>No image uploaded</p>
            <p className={styles.placeholderSubtext}>Click "Upload Character Image" to start</p>
          </div>
        )}
        {isUploading && (
          <div className={styles.uploadOverlay}>
            <div className={styles.uploadSpinner}>⏳</div>
            <p>Uploading...</p>
          </div>
        )}
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileSelect}
        style={{ display: "none" }}
      />
      <button
        onClick={() => fileInputRef.current?.click()}
        disabled={isUploading}
        className={styles.uploadButton}
      >
        <span className={styles.buttonIcon}>📤</span>
        {imageUrlToShow ? "Change Image" : "Upload Character Image"}
      </button>
    </div>
  );
}
