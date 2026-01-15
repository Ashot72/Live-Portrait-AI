import { NextRequest, NextResponse } from "next/server";
import { fal } from "@fal-ai/client";

// Configure Fal.ai client
fal.config({
  credentials: process.env.FAL_KEY,
});

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file") as File;

    if (!file) {
      return NextResponse.json(
        { error: "No file provided" },
        { status: 400 }
      );
    }

    if (!process.env.FAL_KEY) {
      console.error("FAL_KEY is not set in environment variables");
      return NextResponse.json(
        { error: "Fal.ai API key is not configured" },
        { status: 500 }
      );
    }

    console.log("Uploading file to Fal.ai:", {
      fileName: file.name,
      fileSize: file.size,
      fileType: file.type,
    });

    // Upload to fal.storage with predefined name
    const fileWithName = new File([file], file.name || 'uploaded-file', { type: file.type });
    const uploadedUrl = await fal.storage.upload(fileWithName);

    if (!uploadedUrl) {
      throw new Error("No URL returned from Fal.ai storage");
    }

    console.log("Fal.ai upload successful:", uploadedUrl);
    return NextResponse.json({ url: uploadedUrl });
  } catch (error: any) {
    console.error("Upload error:", error);
    return NextResponse.json(
      { error: error.message || "Internal server error" },
      { status: 500 }
    );
  }
}
