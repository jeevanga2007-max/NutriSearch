import { useCallback, useEffect, useRef, useState } from "react";
import { apiUrl, FETCH_CREDENTIALS } from "@/lib/api";

const STEPS = [
  {
    key: "front",
    label: "Step 1: Front Pack (Optional)",
    instruction: "Capture the front of the packaging for product name, brand, and pack size (optional)."
  },
  {
    key: "ingredients",
    label: "Step 2: Ingredients",
    instruction: "Place the ingredients list inside the scanning frame and capture a clear image."
  },
  {
    key: "nutrition",
    label: "Step 3: Nutrition Label",
    instruction: "Position the nutritional information table inside the scanning frame."
  }
];

const PROGRESS_STAGES = [
  "Uploading images...",
  "Reading product information...",
  "Identifying ingredients...",
  "Extracting nutritional values...",
  "Validating extracted information...",
  "Filling product details..."
];

function stopStream(stream) {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      /* ignore */
    }
  }
}

function resizeCanvasToJpeg(source, width, height, maxDim = 1600) {
  const scale = Math.min(1, maxDim / Math.max(width, height));
  const targetW = Math.max(1, Math.round(width * scale));
  const targetH = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(source, 0, 0, targetW, targetH);
  return canvas.toDataURL("image/jpeg", 0.86);
}

async function fileToCompressedDataUrl(file) {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = objectUrl;
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
    });
    return resizeCanvasToJpeg(img, img.naturalWidth || img.width, img.naturalHeight || img.height);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export default function SmartProductScannerModal({
  open,
  initialStep = 0,
  onClose,
  onExtracted
}) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileInputRef = useRef(null);

  const [stepIdx, setStepIdx] = useState(initialStep);
  const [captures, setCaptures] = useState({ front: null, ingredients: null, nutrition: null });
  const [devices, setDevices] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [cameraState, setCameraState] = useState("starting");
  const [cameraError, setCameraError] = useState("");

  const [extracting, setExtracting] = useState(false);
  const [progressIdx, setProgressIdx] = useState(0);
  const [extractError, setExtractError] = useState(null);

  const currentStep = STEPS[stepIdx] || STEPS[0];
  const currentCapture = captures[currentStep.key];

  const cleanupCamera = useCallback(() => {
    if (streamRef.current) {
      stopStream(streamRef.current);
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    if (!open) {
      cleanupCamera();
      return;
    }
    setStepIdx(initialStep);
    setExtractError(null);
    setExtracting(false);
    setProgressIdx(0);
  }, [open, initialStep, cleanupCamera]);

  useEffect(() => {
    if (!open || currentCapture || extracting || extractError) {
      cleanupCamera();
      return undefined;
    }

    let cancelled = false;
    setCameraState("starting");
    setCameraError("");

    async function startCamera() {
      if (typeof window !== "undefined" && window.isSecureContext === false) {
        setCameraState("unavailable");
        setCameraError("Camera access requires HTTPS or localhost. Upload an image instead.");
        return;
      }
      if (!navigator?.mediaDevices?.getUserMedia) {
        setCameraState("unavailable");
        setCameraError("Camera access is not supported in this browser. Upload an image instead.");
        return;
      }

      const constraints = selectedDeviceId
        ? { video: { deviceId: { exact: selectedDeviceId } }, audio: false }
        : { video: { facingMode: { ideal: "environment" } }, audio: false };

      try {
        let stream;
        try {
          stream = await navigator.mediaDevices.getUserMedia(constraints);
        } catch (err) {
          if (err && (err.name === "OverconstrainedError" || err.name === "ConstraintNotSatisfiedError")) {
            stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          } else {
            throw err;
          }
        }
        if (cancelled) {
          stopStream(stream);
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        if (cancelled) return;
        setCameraState("ready");

        if (navigator.mediaDevices.enumerateDevices) {
          const all = await navigator.mediaDevices.enumerateDevices();
          if (!cancelled) {
            setDevices(all.filter((d) => d.kind === "videoinput"));
          }
        }
      } catch (err) {
        if (cancelled) return;
        cleanupCamera();
        setCameraState("unavailable");
        const denied = err && (err.name === "NotAllowedError" || err.name === "PermissionDeniedError");
        setCameraError(
          denied
            ? "Camera permission was denied. Allow camera access in browser settings or upload a photo below."
            : "Camera is unavailable. You can upload a photo of the label below."
        );
      }
    }

    startCamera();
    return () => {
      cancelled = true;
      cleanupCamera();
    };
  }, [open, stepIdx, currentCapture, selectedDeviceId, extracting, extractError, cleanupCamera]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !extracting) {
        cleanupCamera();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, extracting, cleanupCamera, onClose]);

  if (!open) return null;

  function handleCaptureFrame() {
    const video = videoRef.current;
    if (!video || video.readyState < 2) return;
    const dataUrl = resizeCanvasToJpeg(video, video.videoWidth || 1280, video.videoHeight || 720);
    setCaptures((prev) => ({ ...prev, [currentStep.key]: dataUrl }));
    cleanupCamera();
  }

  async function handleFileUpload(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await fileToCompressedDataUrl(file);
      setCaptures((prev) => ({ ...prev, [currentStep.key]: dataUrl }));
      cleanupCamera();
    } catch {
      setCameraError("Could not read that image file. Please try another photo.");
    }
  }

  async function handleRunExtraction() {
    if (!captures.front && !captures.ingredients && !captures.nutrition) return;

    cleanupCamera();
    setExtractError(null);
    setExtracting(true);
    setProgressIdx(0);

    const timer = setInterval(() => {
      setProgressIdx((idx) => (idx < PROGRESS_STAGES.length - 2 ? idx + 1 : idx));
    }, 900);

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 30000) : null;

    try {
      const response = await fetch(apiUrl("/api/products/extract-label"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: FETCH_CREDENTIALS,
        signal: controller ? controller.signal : undefined,
        body: JSON.stringify({
          frontImage: captures.front,
          ingredientsImage: captures.ingredients,
          nutritionImage: captures.nutrition
        })
      });

      const data = await response.json().catch(() => ({}));
      clearInterval(timer);
      if (timeoutId) clearTimeout(timeoutId);

      if (!response.ok || !data.ok) {
        setExtracting(false);
        setExtractError({
          errorCode: data.errorCode || "EXTRACTION_FAILURE",
          title: data.title || "Unable to Read Image",
          message:
            data.message ||
            data.error ||
            "Something went wrong while processing your image. Please try again. If the issue continues, you can enter the product details manually.",
          actions: data.actions || ["Try Again", "Enter Manually"]
        });
        return;
      }

      setProgressIdx(PROGRESS_STAGES.length - 1);
      setExtracting(false);
      onExtracted(data);
    } catch (err) {
      clearInterval(timer);
      if (timeoutId) clearTimeout(timeoutId);
      setExtracting(false);
      const timedOut = err && err.name === "AbortError";
      setExtractError({
        errorCode: "EXTRACTION_FAILURE",
        title: "Unable to Read Image",
        message: timedOut
          ? "Image analysis timed out. Please try again with clearer, smaller photos or enter details manually."
          : "Network error while reading your images. Please check your connection and try again.",
        actions: ["Try Again", "Enter Manually"]
      });
    }
  }

  function handleErrorAction(actionLabel) {
    setExtractError(null);
    if (actionLabel === "Continue Manually" || actionLabel === "Enter Manually") {
      cleanupCamera();
      onClose();
      return;
    }
    if (actionLabel === "Retake Ingredients Image") {
      setCaptures((prev) => ({ ...prev, ingredients: null }));
      setStepIdx(1);
      return;
    }
    if (actionLabel === "Retake Nutrition Image") {
      setCaptures((prev) => ({ ...prev, nutrition: null }));
      setStepIdx(2);
      return;
    }
    if (actionLabel === "Retake Image" || actionLabel === "Upload Another Image" || actionLabel === "Choose Another Image") {
      setCaptures((prev) => ({ ...prev, [currentStep.key]: null }));
      return;
    }
    if (actionLabel === "Scan Again") {
      setCaptures({ front: null, ingredients: null, nutrition: null });
      setStepIdx(0);
    }
  }

  const hasAnyCapture = Boolean(captures.front || captures.ingredients || captures.nutrition);

  return (
    <div
      className="scanner-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="smartScannerTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget && !extracting) {
          cleanupCamera();
          onClose();
        }
      }}
    >
      <div className="scanner-modal smart-scanner-modal">
        <div className="scanner-header">
          <h2 id="smartScannerTitle">Scan Product Using Camera</h2>
          <button
            type="button"
            className="scanner-close-btn"
            aria-label="Close smart product scanner"
            disabled={extracting}
            onClick={() => {
              cleanupCamera();
              onClose();
            }}
          >
            ✕
          </button>
        </div>

        {/* Step Tabs */}
        <div className="smart-step-tabs" role="tablist" aria-label="Capture steps">
          {STEPS.map((step, idx) => {
            const done = Boolean(captures[step.key]);
            return (
              <button
                key={step.key}
                type="button"
                role="tab"
                aria-selected={stepIdx === idx}
                disabled={extracting}
                className={`smart-step-tab${stepIdx === idx ? " active" : ""}${done ? " done" : ""}`}
                onClick={() => {
                  setExtractError(null);
                  setStepIdx(idx);
                }}
              >
                <span>{done ? "✓ " : ""}{step.label}</span>
              </button>
            );
          })}
        </div>

        {extracting ? (
          <div className="smart-progress-box" role="status" aria-live="polite">
            <div className="smart-spinner" aria-hidden="true" />
            <h3>Reading Packaging...</h3>
            <ul className="smart-progress-list">
              {PROGRESS_STAGES.map((stage, idx) => (
                <li
                  key={stage}
                  className={idx < progressIdx ? "done" : idx === progressIdx ? "active" : ""}
                >
                  {idx < progressIdx ? "✓ " : idx === progressIdx ? "● " : "○ "}
                  {stage}
                </li>
              ))}
            </ul>
          </div>
        ) : extractError ? (
          <div className="smart-error-card" role="alert">
            <h3>{extractError.title}</h3>
            <p>{extractError.message}</p>
            <div className="scanner-lookup-actions">
              {extractError.actions.map((act) => (
                <button
                  key={act}
                  type="button"
                  className={act.includes("Manually") ? "btn-outline" : "btn-primary"}
                  onClick={() => handleErrorAction(act)}
                >
                  {act}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <p className="scanner-status">{currentStep.instruction}</p>

            {devices.length > 1 && !currentCapture && (
              <div className="smart-camera-select">
                <label htmlFor="cameraDeviceSelect">Camera:</label>
                <select
                  id="cameraDeviceSelect"
                  value={selectedDeviceId}
                  onChange={(e) => setSelectedDeviceId(e.target.value)}
                >
                  <option value="">Auto (Rear preferred)</option>
                  {devices.map((d, i) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Camera ${i + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="scanner-viewport">
              {currentCapture ? (
                <img src={currentCapture} alt={`${currentStep.label} preview`} className="scanner-video is-active" />
              ) : (
                <>
                  <video
                    ref={videoRef}
                    className={`scanner-video${cameraState === "ready" ? " is-active" : ""}`}
                    playsInline
                    muted
                    autoPlay
                  />
                  {cameraState === "ready" && (
                    <div className="scanner-reticle" aria-hidden="true">
                      <span className="scanner-corner scanner-corner-tl" />
                      <span className="scanner-corner scanner-corner-tr" />
                      <span className="scanner-corner scanner-corner-bl" />
                      <span className="scanner-corner scanner-corner-br" />
                      <div className="scanner-reticle-line" />
                    </div>
                  )}
                  {cameraState !== "ready" && (
                    <div className="scanner-placeholder">
                      <span>📷</span>
                    </div>
                  )}
                </>
              )}
            </div>

            {cameraError && !currentCapture && (
              <p className="status-message error" role="alert">
                {cameraError}
              </p>
            )}

            <div className="scanner-upload-row">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="sr-only"
                aria-label={`Upload photo for ${currentStep.label}`}
                onChange={handleFileUpload}
              />

              {currentCapture ? (
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => setCaptures((prev) => ({ ...prev, [currentStep.key]: null }))}
                >
                  Retake
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-primary"
                  disabled={cameraState !== "ready"}
                  onClick={handleCaptureFrame}
                >
                  Capture
                </button>
              )}

              <button
                type="button"
                className="btn-outline"
                onClick={() => fileInputRef.current?.click()}
              >
                Upload Image
              </button>

              {stepIdx < STEPS.length - 1 && (
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => setStepIdx((i) => i + 1)}
                >
                  {currentCapture ? "Next Step →" : "Skip →"}
                </button>
              )}
            </div>

            <div className="scanner-lookup-actions" style={{ borderTop: "1px solid var(--rule-line)", paddingTop: 10 }}>
              <button
                type="button"
                className="btn-outline"
                onClick={() => {
                  cleanupCamera();
                  onClose();
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={!hasAnyCapture}
                onClick={handleRunExtraction}
              >
                Extract Product Info
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
