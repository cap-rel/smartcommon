import { useCallback, useEffect, useRef, useState } from "react";
import { FaXmark, FaRotate, FaImage } from "react-icons/fa6";

import { DEFAULT_LABELS, DEFAULT_VIDEO_CONSTRAINTS, defaultProps, propTypes } from "./props";
import { computeFrame, fitSize, frameToSource } from "./frameGeometry";
import { useComponentLabels } from "lib/hooks/local/useComponentLabels";
import { useDialog } from "lib/hooks/local/useDialog";
import { createLogger } from "lib/utils";

const log = createLogger("FramedCamera");

const stopStream = (stream) => {
    if (!stream) {
        return;
    }
    stream.getTracks().forEach((track) => {
        try {
            track.stop();
        } catch (err) {
            log.warning("camera track not stopped", err);
        }
    });
};

/**
 * Full screen camera with a frame drawn over the live picture. The photo keeps
 * only what is inside the frame (plus a small margin): the user frames the
 * subject, so nothing is cut by guesswork.
 *
 * Without camera (no getUserMedia, permission denied, no device), the user
 * picks a photo instead, handed over as picked.
 *
 * Mount gate: the camera only runs while open.
 */
export const FramedCamera = (props) => {
    if (!props.open) {
        return null;
    }

    return <FramedCameraContent {...props} />;
};

const FramedCameraContent = (props) => {
    const {
        onCapture,
        onClose,
        ratio = defaultProps.ratio,
        inset = defaultProps.inset,
        margin = defaultProps.margin,
        maxSide = defaultProps.maxSide,
        quality = defaultProps.quality,
        videoConstraints,
        labels: userLabels = {},
    } = props;

    const labels = { ...DEFAULT_LABELS, ...useComponentLabels("FramedCamera", userLabels) };

    const videoRef = useRef(null);
    const stageRef = useRef(null);
    const fileRef = useRef(null);
    const streamRef = useRef(null);
    const constraintsRef = useRef(videoConstraints);
    const errorLabelsRef = useRef(labels);
    useEffect(() => {
        errorLabelsRef.current = labels;
    });

    const [cameraError, setCameraError] = useState(null);
    const [ready, setReady] = useState(false);
    const [capturing, setCapturing] = useState(false);
    const [captureError, setCaptureError] = useState(null);
    const [upright, setUpright] = useState(ratio <= 1);
    const [stage, setStage] = useState({ width: 0, height: 0 });

    // Camera stream, stopped when the component closes
    useEffect(() => {
        let cancelled = false;
        if (!navigator.mediaDevices?.getUserMedia) {
            log.warning("getUserMedia not available, file picker only");
            setCameraError(errorLabelsRef.current.cameraError);
            return undefined;
        }
        navigator.mediaDevices.getUserMedia({ video: constraintsRef.current || DEFAULT_VIDEO_CONSTRAINTS, audio: false })
            .then((stream) => {
                if (cancelled) {
                    stopStream(stream);
                    return;
                }
                streamRef.current = stream;
                const video = videoRef.current;
                if (!video) {
                    log.warning("camera started without a video element");
                    return;
                }
                video.srcObject = stream;
                const playing = video.play();
                if (playing && typeof playing.catch === "function") {
                    playing.catch((err) => log.warning("camera preview did not start", err));
                }
            })
            .catch((err) => {
                if (cancelled) {
                    return;
                }
                log.warning("camera not opened", err);
                const denied = err?.name === "NotAllowedError" || err?.name === "SecurityError";
                setCameraError(denied ? errorLabelsRef.current.cameraPermissionDenied : errorLabelsRef.current.cameraError);
            });
        return () => {
            cancelled = true;
            stopStream(streamRef.current);
            streamRef.current = null;
        };
    }, []);

    // Size of the camera area, to place the frame
    useEffect(() => {
        const el = stageRef.current;
        if (!el) {
            return undefined;
        }
        const measure = () => {
            const rect = el.getBoundingClientRect();
            setStage((prev) => (prev.width === rect.width && prev.height === rect.height
                ? prev
                : { width: rect.width, height: rect.height }));
        };
        measure();
        if (typeof ResizeObserver !== "undefined") {
            const observer = new ResizeObserver(measure);
            observer.observe(el);
            return () => observer.disconnect();
        }
        window.addEventListener("resize", measure);
        return () => window.removeEventListener("resize", measure);
    }, [cameraError]);

    const frameRatio = upright ? Math.min(ratio, 1 / ratio) : Math.max(ratio, 1 / ratio);
    const frame = computeFrame(stage, frameRatio, inset);

    const handleClose = useCallback(() => {
        stopStream(streamRef.current);
        streamRef.current = null;
        onClose();
    }, [onClose]);

    const handleCapture = useCallback(async () => {
        const video = videoRef.current;
        const source = video ? { width: video.videoWidth, height: video.videoHeight } : null;
        const rect = frameToSource(frame, stage, source, margin);
        if (!rect) {
            log.warning("photo not taken: camera image or frame has no size", { stage, source });
            setCaptureError(labels.captureError);
            return;
        }
        setCapturing(true);
        setCaptureError(null);
        try {
            const size = fitSize(rect, maxSide);
            const canvas = document.createElement("canvas");
            canvas.width = size.width;
            canvas.height = size.height;
            canvas.getContext("2d").drawImage(video, rect.x, rect.y, rect.width, rect.height, 0, 0, size.width, size.height);
            const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
            if (!blob) {
                log.warning("photo not encoded");
                setCaptureError(labels.captureError);
                setCapturing(false);
                return;
            }
            if (navigator.vibrate) {
                navigator.vibrate(50);
            }
            const file = new File([blob], `photo-${Date.now()}.jpg`, { type: "image/jpeg" });
            stopStream(streamRef.current);
            streamRef.current = null;
            onCapture(file, { framed: true, width: size.width, height: size.height });
            onClose();
        } catch (err) {
            log.error("photo not taken", err);
            setCaptureError(labels.captureError);
            setCapturing(false);
        }
    }, [frame, stage, margin, maxSide, quality, labels.captureError, onCapture, onClose]);

    const handleFile = useCallback((e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) {
            log.info("no photo picked");
            return;
        }
        stopStream(streamRef.current);
        streamRef.current = null;
        onCapture(file, { framed: false, width: null, height: null });
        onClose();
    }, [onCapture, onClose]);

    const { dialogRef, titleId, onKeyDown } = useDialog({ isOpen: true, onClose: handleClose });

    return (
        <div
            data-component="FramedCamera"
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            onKeyDown={onKeyDown}
            className="fixed inset-0 z-50 flex flex-col bg-black outline-none"
        >
            <div className="flex items-center justify-between px-4 py-3 bg-black/50">
                <h2 id={titleId} className="text-white font-semibold text-lg">{labels.title}</h2>
                <button
                    type="button"
                    onClick={handleClose}
                    className="p-2 rounded-full text-white hover:bg-white/20 outline-none focus-visible:ring-2 focus-visible:ring-white"
                    aria-label={labels.close}
                    title={labels.close}
                >
                    <FaXmark className="text-xl" />
                </button>
            </div>

            {cameraError ? (
                <div className="flex-1 flex flex-col items-center justify-center px-4">
                    <div className="bg-error/20 border border-error rounded-xl p-6 max-w-sm text-center">
                        <p className="text-white mb-4">{cameraError}</p>
                        <button
                            type="button"
                            onClick={() => fileRef.current?.click()}
                            className="px-4 py-2 bg-white text-gray-900 rounded-lg font-medium"
                        >
                            {labels.pickFile}
                        </button>
                    </div>
                </div>
            ) : (
                <div ref={stageRef} data-framed-camera-stage="" className="relative flex-1 overflow-hidden">
                    <video
                        ref={videoRef}
                        playsInline
                        muted
                        autoPlay
                        onLoadedMetadata={() => setReady(true)}
                        className="absolute inset-0 h-full w-full object-cover"
                    />
                    {frame && (
                        <>
                            <div
                                data-framed-camera-frame=""
                                className="absolute rounded-lg border-2 border-white pointer-events-none"
                                style={{
                                    left: frame.x,
                                    top: frame.y,
                                    width: frame.width,
                                    height: frame.height,
                                    boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.55)",
                                }}
                            />
                            <p
                                className="absolute left-0 right-0 px-4 text-center text-sm text-white pointer-events-none"
                                style={{ top: Math.max(4, frame.y - 28) }}
                            >
                                {labels.hint}
                            </p>
                        </>
                    )}
                </div>
            )}

            {captureError && (
                <p role="alert" className="px-4 py-2 text-center text-sm text-white bg-error/60">{captureError}</p>
            )}

            <div className="flex items-center justify-around px-4 py-5 bg-black/50">
                <button
                    type="button"
                    onClick={() => setUpright((v) => !v)}
                    disabled={!!cameraError}
                    className="p-3 rounded-full text-white hover:bg-white/20 disabled:opacity-30 outline-none focus-visible:ring-2 focus-visible:ring-white"
                    aria-label={labels.rotateFrame}
                    title={labels.rotateFrame}
                >
                    <FaRotate className="text-2xl" />
                </button>
                <button
                    type="button"
                    onClick={handleCapture}
                    disabled={!!cameraError || !ready || capturing}
                    className="rounded-full border-4 border-white bg-white/80 disabled:opacity-30 outline-none focus-visible:ring-4 focus-visible:ring-primary"
                    style={{ width: 72, height: 72 }}
                    aria-label={labels.capture}
                    title={labels.capture}
                />
                <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="p-3 rounded-full text-white hover:bg-white/20 outline-none focus-visible:ring-2 focus-visible:ring-white"
                    aria-label={labels.pickFile}
                    title={labels.pickFile}
                >
                    <FaImage className="text-2xl" />
                </button>
            </div>

            <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={handleFile}
                className="hidden"
                data-framed-camera-file=""
                tabIndex={-1}
            />
        </div>
    );
};

FramedCamera.propTypes = propTypes;
FramedCamera.defaultProps = defaultProps;
