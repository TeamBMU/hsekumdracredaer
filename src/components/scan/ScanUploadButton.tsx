"use client";

import { useRef, type ChangeEvent, type ReactNode } from "react";
import { cropToCanvas, fileToBitmap } from "@/lib/utils/imagePreprocess";

const UPLOAD_MAX_WIDTH = 3200;

interface ScanUploadButtonProps {
  onImage: (canvas: HTMLCanvasElement) => void;
  onError: (message: string) => void;
  className?: string;
  children: ReactNode;
}

/** Pick a card photo from the gallery (or the phone's camera app) */
export default function ScanUploadButton({
  onImage,
  onError,
  className,
  children,
}: ScanUploadButtonProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // allow choosing the same file again
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      onError("Please choose an image file (JPG, PNG, WebP or HEIC).");
      return;
    }

    try {
      const bitmap = await fileToBitmap(file);
      // Keep full detail (up to 3200px) - the photo is cropped to the card next
      const canvas = cropToCanvas(
        bitmap,
        { x: 0, y: 0, width: bitmap.width, height: bitmap.height },
        Math.min(bitmap.width, UPLOAD_MAX_WIDTH),
      );
      bitmap.close();
      onImage(canvas);
    } catch {
      onError("This image could not be opened. Try a JPG or PNG photo.");
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={() => inputRef.current?.click()}>
        {children}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={handleChange}
      />
    </>
  );
}
