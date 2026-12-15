// Geometry of FramedCamera: where the frame sits on the screen, and which part
// of the camera image it covers. Pure functions, no DOM.

/**
 * Largest frame of the given ratio that fits the stage, centred, with an inset.
 *
 * @param {object} stage           { width, height } of the camera area, in CSS px
 * @param {number} ratio           frame width / height
 * @param {number} inset           free space kept around the frame, as a share
 *                                 of the stage's smaller side
 * @return {{x:number,y:number,width:number,height:number}|null} null while the
 *         stage has no size yet
 */
export const computeFrame = (stage, ratio, inset) => {
    if (!stage || stage.width <= 0 || stage.height <= 0 || !(ratio > 0)) {
        return null;
    }
    const pad = Math.min(stage.width, stage.height) * inset;
    const availWidth = Math.max(1, stage.width - 2 * pad);
    const availHeight = Math.max(1, stage.height - 2 * pad);
    const width = Math.min(availWidth, availHeight * ratio);
    const height = width / ratio;
    return {
        x: (stage.width - width) / 2,
        y: (stage.height - height) / 2,
        width,
        height,
    };
};

/**
 * Part of the camera image that the frame covers, grown by a margin.
 *
 * The video fills the stage like CSS `object-fit: cover`: scaled to cover it,
 * centred, the overflow cut on one axis.
 *
 * @param {object} frame   frame on the stage, from computeFrame()
 * @param {object} stage   { width, height } of the stage, in CSS px
 * @param {object} source  { width, height } of the camera image, in px
 * @param {number} margin  share of the frame size added on each side, so a
 *                         subject slightly out of the frame is not cut
 * @return {{x:number,y:number,width:number,height:number}|null} integer
 *         rectangle inside the camera image, null when a size is missing
 */
export const frameToSource = (frame, stage, source, margin) => {
    if (!frame || !stage || !source || stage.width <= 0 || stage.height <= 0
        || source.width <= 0 || source.height <= 0) {
        return null;
    }
    const scale = Math.max(stage.width / source.width, stage.height / source.height);
    const offsetX = (stage.width - source.width * scale) / 2;
    const offsetY = (stage.height - source.height * scale) / 2;

    const left = frame.x - frame.width * margin;
    const top = frame.y - frame.height * margin;
    const right = frame.x + frame.width * (1 + margin);
    const bottom = frame.y + frame.height * (1 + margin);

    const clampX = (v) => Math.min(source.width, Math.max(0, v));
    const clampY = (v) => Math.min(source.height, Math.max(0, v));
    const x0 = Math.round(clampX((left - offsetX) / scale));
    const y0 = Math.round(clampY((top - offsetY) / scale));
    const x1 = Math.round(clampX((right - offsetX) / scale));
    const y1 = Math.round(clampY((bottom - offsetY) / scale));
    if (x1 - x0 < 1 || y1 - y0 < 1) {
        return null;
    }
    return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
};

/**
 * Output size of a crop whose longer side is capped.
 *
 * @param {object} rect     { width, height } of the crop
 * @param {number} maxSide  cap of the longer side, in px
 * @return {{width:number,height:number}}
 */
export const fitSize = (rect, maxSide) => {
    const scale = Math.min(1, maxSide / Math.max(rect.width, rect.height));
    return {
        width: Math.max(1, Math.round(rect.width * scale)),
        height: Math.max(1, Math.round(rect.height * scale)),
    };
};
