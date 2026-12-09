"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type CameraStatus = "idle" | "starting" | "ready" | "denied" | "unavailable" | "error";

/** Camera features not yet in TypeScript's built-in types */
interface ExtraCapabilities {
  torch?: boolean;
  focusMode?: string[];
}

/**
 * Controls the device camera (rear camera preferred) for a <video> element.
 * Camera access needs HTTPS (or localhost).
 */
export function useCamera() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [status, setStatus] = useState<CameraStatus>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setStatus("idle");
    setTorchOn(false);
  }, []);

  const start = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("unavailable");
      setErrorMessage(
        window.isSecureContext
          ? "This browser does not support the camera. Please upload a photo instead."
          : "Camera needs a secure (https) connection. Please upload a photo instead.",
      );
      return;
    }

    setStatus("starting");
    setErrorMessage(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          // as sharp as the phone allows - small card text needs pixels
          width: { ideal: 2560 },
          height: { ideal: 1440 },
        },
      });
      streamRef.current = stream;

      const [track] = stream.getVideoTracks();
      const capabilities = (track?.getCapabilities?.() ?? {}) as MediaTrackCapabilities & ExtraCapabilities;
      setTorchSupported(Boolean(capabilities.torch));
      if (capabilities.focusMode?.includes("continuous")) {
        // keep re-focusing as the card moves closer / further
        track
          .applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] })
          .catch(() => {});
      }

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
      }
      setStatus("ready");
    } catch (error) {
      const name = error instanceof DOMException ? error.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") {
        setStatus("denied");
        setErrorMessage("Camera permission was blocked. Allow it in browser settings, or upload a photo.");
      } else if (name === "NotFoundError" || name === "OverconstrainedError") {
        setStatus("unavailable");
        setErrorMessage("No camera found on this device. Please upload a photo instead.");
      } else {
        setStatus("error");
        setErrorMessage("Could not start the camera. Please try again or upload a photo.");
      }
    }
  }, []);

  /** Switch the phone's flash light on / off (only where supported) */
  const toggleTorch = useCallback(async () => {
    const [track] = streamRef.current?.getVideoTracks() ?? [];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  }, [torchOn]);

  // Always release the camera when the component unmounts
  useEffect(() => stop, [stop]);

  return { videoRef, status, errorMessage, start, stop, torchSupported, torchOn, toggleTorch };
}
