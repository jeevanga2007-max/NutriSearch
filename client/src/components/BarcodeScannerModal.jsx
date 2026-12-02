import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import { normalizeBarcode } from "@/lib/barcode";

const SUPPORTED_DETECTOR_FORMATS = [
  "ean_13",
  "ean_8",
  "upc_a",
  "upc_e",
  "code_128",
  "code_39",
  "itf"
];

function stopStream(stream) {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      /* ignore track stop errors on teardown */
    }
  }
}

function describeCameraError(err) {
  const name = err?.name || "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "Camera permission was denied. Allow camera access, upload a barcode image, or enter the code manually.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No camera was found on this device. Upload a barcode image or enter the code manually.";
  }
  if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError") {
    return "Camera is unavailable or already in use by another app. Upload a barcode image or enter the code manually.";
  }
  return "Could not start the camera. Upload a barcode image or enter the code manually.";
}

async function decodeImageFile(file) {
  const objectUrl = URL.createObjectURL(file);
  try {
    if (typeof window !== "undefined" && "BarcodeDetector" in window) {
      try {
        const img = new Image();
        img.src = objectUrl;
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
        });
        const detector = new window.BarcodeDetector({ formats: SUPPORTED_DETECTOR_FORMATS });
        const found = await detector.detect(img);
        for (const item of found) {
          const normalized = normalizeBarcode(item.rawValue);
          if (normalized) return normalized;
        }
      } catch {
        /* fall through to ZXing image decoder */
      }
    }

    const reader = new BrowserMultiFormatReader();
    const result = await reader.decodeFromImageUrl(objectUrl);
    return normalizeBarcode(result?.getText?.() || "");
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export default function BarcodeScannerModal({
  open,
  onClose,
  onDetected,
  title = "Scan Product Barcode",
  children = null
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const controlsRef = useRef(null);
  const rafRef = useRef(0);
  const detectedRef = useRef(false);
  const fileInputRef = useRef(null);

  const [cameraState, setCameraState] = useState("starting");
  const [cameraMessage, setCameraMessage] = useState("Position the product barcode inside the frame.");
  const [manualCode, setManualCode] = useState("");
  const [manualError, setManualError] = useState("");
  const [decodingImage, setDecodingImage] = useState(false);

  useEffect(() => {
    if (!open) return undefined;

    let cancelled = false;
    detectedRef.current = Boolean(children);
    setCameraState(children ? "paused" : "starting");
    setCameraMessage("Requesting camera access...");
    setManualCode("");
    setManualError("");
    setDecodingImage(false);

    function cleanupCamera() {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
      if (controlsRef.current) {
        try {
          controlsRef.current.stop();
        } catch {
          /* ignore reader stop errors */
        }
        controlsRef.current = null;
      }
      if (streamRef.current) {
        stopStream(streamRef.current);
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    }

    if (children) {
      cleanupCamera();
      return () => {
        cancelled = true;
        cleanupCamera();
      };
    }

    function handleMatch(rawValue) {
      if (cancelled || detectedRef.current) return false;
      const code = normalizeBarcode(rawValue);
      if (!code) return false;
      detectedRef.current = true;
      cleanupCamera();
      onDetected(code);
      return true;
    }

    async function getCameraStream() {
      try {
        return await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false
        });
      } catch (err) {
        if (err && (err.name === "OverconstrainedError" || err.name === "ConstraintNotSatisfiedError")) {
          return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        }
        throw err;
      }
    }

    async function startNativeDetector() {
      const stream = await getCameraStream();
      if (cancelled) {
        stopStream(stream);
        return;
      }
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        stopStream(stream);
        return;
      }
      video.srcObject = stream;
      await video.play();
      if (cancelled) return;

      const detector = new window.BarcodeDetector({ formats: SUPPORTED_DETECTOR_FORMATS });
      setCameraState("scanning");
      setCameraMessage("Position the product barcode inside the frame.");

      const tick = async () => {
        if (cancelled || detectedRef.current) return;
        try {
          if (video.readyState >= 2) {
            const barcodes = await detector.detect(video);
            for (const item of barcodes) {
              if (handleMatch(item.rawValue)) return;
            }
          }
        } catch {
          /* ignore transient frame detection errors */
        }
        if (!cancelled && !detectedRef.current) {
          rafRef.current = requestAnimationFrame(tick);
        }
      };
      rafRef.current = requestAnimationFrame(tick);
    }

    async function startZxingFallback() {
      const reader = new BrowserMultiFormatReader();
      const video = videoRef.current;
      if (!video) return;
      let controls;
      try {
        controls = await reader.decodeFromConstraints(
          { video: { facingMode: { ideal: "environment" } }, audio: false },
          video,
          (result) => {
            if (result) {
              handleMatch(result.getText());
            }
          }
        );
      } catch (err) {
        if (err && (err.name === "OverconstrainedError" || err.name === "ConstraintNotSatisfiedError")) {
          controls = await reader.decodeFromConstraints(
            { video: true, audio: false },
            video,
            (result) => {
              if (result) {
                handleMatch(result.getText());
              }
            }
          );
        } else {
          throw err;
        }
      }
      if (cancelled) {
        try {
          controls.stop();
        } catch {
          /* ignore */
        }
        return;
      }
      controlsRef.current = controls;
      if (video.srcObject instanceof MediaStream) {
        streamRef.current = video.srcObject;
      }
      setCameraState("scanning");
      setCameraMessage("Position the product barcode inside the frame.");
    }

    async function start() {
      if (typeof window !== "undefined" && window.isSecureContext === false) {
        setCameraState("unavailable");
        setCameraMessage(
          "Camera access requires HTTPS or localhost. Upload a barcode image or enter the code manually."
        );
        return;
      }
      if (!navigator?.mediaDevices?.getUserMedia) {
        setCameraState("unavailable");
        setCameraMessage(
          "Camera access is not supported in this browser. Upload a barcode image or enter the code manually."
        );
        return;
      }

      try {
        if (typeof window !== "undefined" && "BarcodeDetector" in window) {
          let formatsSupported = true;
          if (typeof window.BarcodeDetector.getSupportedFormats === "function") {
            const supported = await window.BarcodeDetector.getSupportedFormats();
            formatsSupported = SUPPORTED_DETECTOR_FORMATS.some((f) => supported.includes(f));
          }
          if (formatsSupported) {
            await startNativeDetector();
            return;
          }
        }
        await startZxingFallback();
      } catch (err) {
        if (cancelled) return;
        cleanupCamera();
        setCameraState("unavailable");
        setCameraMessage(describeCameraError(err));
      }
    }

    start();

    function onKeyDown(e) {
      if (e.key === "Escape") {
        cleanupCamera();
        onClose();
      }
    }
    window.addEventListener("keydown", onKeyDown);

    return () => {
      cancelled = true;
      window.removeEventListener("keydown", onKeyDown);
      cleanupCamera();
    };
  }, [open, children, onClose, onDetected]);

  if (!open) return null;

  function handleManualSubmit(e) {
    e.preventDefault();
    const normalized = normalizeBarcode(manualCode);
    if (!normalized) {
      setManualError("Enter a valid 8–14 digit barcode.");
      return;
    }
    setManualError("");
    detectedRef.current = true;
    onDetected(normalized);
  }

  async function handleImageUpload(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setManualError("");
    setDecodingImage(true);
    try {
      const code = await decodeImageFile(file);
      if (!code) {
        setManualError("No valid 8–14 digit barcode was detected in that image.");
        return;
      }
      detectedRef.current = true;
      onDetected(code);
    } catch {
      setManualError("Barcode not detected in the uploaded image. Try a clearer photo or enter the code manually.");
    } finally {
      setDecodingImage(false);
    }
  }

  return (
    <div
      className="scanner-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scannerModalTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="scanner-modal">
        <div className="scanner-header">
          <h2 id="scannerModalTitle">{title}</h2>
          <button
            type="button"
            className="scanner-close-btn"
            aria-label="Close barcode scanner"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        {children ? (
          <div className="scanner-result-body">{children}</div>
        ) : (
          <>
            <div className="scanner-viewport">
              <video
                ref={videoRef}
                className={`scanner-video${cameraState === "scanning" ? " is-active" : ""}`}
                playsInline
                muted
                autoPlay
              />
              {cameraState === "scanning" && (
                <div className="scanner-reticle" aria-hidden="true">
                  <span className="scanner-corner scanner-corner-tl" />
                  <span className="scanner-corner scanner-corner-tr" />
                  <span className="scanner-corner scanner-corner-bl" />
                  <span className="scanner-corner scanner-corner-br" />
                  <div className="scanner-reticle-line" />
                </div>
              )}
              {cameraState !== "scanning" && (
                <div className="scanner-placeholder">
                  <span>📷</span>
                </div>
              )}
            </div>

            <p className="scanner-status" role="status" aria-live="polite">
              {cameraMessage}
            </p>

            <div className="scanner-upload-row">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="sr-only"
                aria-label="Upload an image containing a barcode"
                onChange={handleImageUpload}
              />
              <button
                type="button"
                className="btn-outline scanner-upload-btn"
                disabled={decodingImage}
                onClick={() => fileInputRef.current?.click()}
              >
                {decodingImage ? "Reading image..." : "Upload barcode image"}
              </button>
              <button type="button" className="btn-outline" onClick={onClose}>
                Cancel
              </button>
            </div>

            <form className="scanner-manual-form" onSubmit={handleManualSubmit}>
              <label htmlFor="manualBarcodeInput" className="scanner-manual-label">
                Or enter barcode manually (8–14 digits)
              </label>
              <div className="scanner-manual-row">
                <input
                  id="manualBarcodeInput"
                  type="text"
                  inputMode="numeric"
                  placeholder="e.g. 8901058000290"
                  value={manualCode}
                  onChange={(e) => {
                    setManualCode(e.target.value);
                    if (manualError) setManualError("");
                  }}
                />
                <button type="submit" className="btn-primary">
                  Use code
                </button>
              </div>
              {manualError && (
                <p className="status-message error" role="alert">
                  {manualError}
                </p>
              )}
            </form>
          </>
        )}
      </div>
    </div>
  );
}
