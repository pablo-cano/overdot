export const outputFrameCount = (duration, fps) => Math.max(1, Math.ceil(duration * fps - 1e-9));

export function sampleTimes(k, fps, samples, shutter = 360, window = 'after') {
    const span = Math.min(360, Math.max(0, shutter)) / 360 / fps, centre = (window === 'centred' ? k : k + 0.5) / fps;
    if (span === 1 / fps && window === 'after')
        return Array.from({ length: samples }, (_, j) => (samples * k + j + 0.5) / (fps * samples));
    return Array.from({ length: samples }, (_, j) => Math.max(0, centre + ((j + 0.5) / samples - 0.5) * span));
}

function addStops(gradient, stops) {
    stops.forEach((stop, i) => {
        if (typeof stop === 'string')
            gradient.addColorStop(stops.length === 1 ? 0 : i / (stops.length - 1), stop);
        else
            gradient.addColorStop(Math.min(1, Math.max(0, stop[0])), stop[1]);
    });
    return gradient;
}

export function createDrawing(c, width, height) {
    let fill = true, stroke = false;
    const stack = [];
    const paint = () => { if (fill)
        c.fill(); if (stroke)
        c.stroke(); };
    const font = () => /^(.*?)([\d.]+)px\s+(.+)$/.exec(c.font);
    const draw = Object.freeze({
        fill(color) { c.fillStyle = color; fill = true; },
        noFill() { fill = false; },
        stroke(color) { c.strokeStyle = color; stroke = true; },
        noStroke() { stroke = false; },
        strokeWeight(value) { c.lineWidth = value; },
        strokeCap(value) { c.lineCap = value; },
        strokeJoin(value) { c.lineJoin = value; },
        opacity(value) { c.globalAlpha = Math.min(1, Math.max(0, value)); },
        push() { c.save(); stack.push({ fill, stroke }); },
        pop() {
            const saved = stack.pop();
            if (!saved)
                throw new Error('draw.pop() requires a matching draw.push()');
            c.restore();
            fill = saved.fill;
            stroke = saved.stroke;
        },
        translate(x, y) { c.translate(x, y); },
        rotate(value) { c.rotate(value); },
        scale(x, y = x) { c.scale(x, y); },
        background(color) {
            c.save();
            c.resetTransform();
            c.globalAlpha = 1;
            c.globalCompositeOperation = 'source-over';
            c.filter = 'none';
            c.shadowColor = 'transparent';
            c.clearRect(0, 0, width, height);
            c.fillStyle = color;
            c.fillRect(0, 0, width, height);
            c.restore();
        },
        rect(x, y, w, h, radius = 0) {
            if (radius === 0) {
                if (fill)
                    c.fillRect(x, y, w, h);
                if (stroke)
                    c.strokeRect(x, y, w, h);
            }
            else {
                c.beginPath();
                c.roundRect(x, y, w, h, radius);
                paint();
            }
        },
        circle(x, y, diameter) { c.beginPath(); c.arc(x, y, diameter / 2, 0, Math.PI * 2); paint(); },
        ellipse(x, y, w, h) { c.beginPath(); c.ellipse(x, y, w / 2, h / 2, 0, 0, Math.PI * 2); paint(); },
        arc(x, y, w, h, start, end) {
            c.beginPath();
            if (w === h)
                c.arc(x, y, w / 2, start, end);
            else
                c.ellipse(x, y, w / 2, h / 2, 0, start, end);
            paint();
        },
        line(x1, y1, x2, y2) {
            if (!stroke)
                return;
            c.beginPath();
            c.moveTo(x1, y1);
            c.lineTo(x2, y2);
            c.stroke();
        },
        triangle(x1, y1, x2, y2, x3, y3) {
            c.beginPath();
            c.moveTo(x1, y1);
            c.lineTo(x2, y2);
            c.lineTo(x3, y3);
            c.closePath();
            paint();
        },
        path(value, rule = 'nonzero') { if (fill)
            c.fill(value, rule); if (stroke)
            c.stroke(value); },
        textFont(family, weight = 'normal') { c.font = `${weight} ${font()?.[2] ?? 10}px ${family}`; },
        textSize(size) {
            if (!Number.isFinite(size) || size <= 0)
                throw new Error('draw.textSize() requires a positive finite size');
            const current = font();
            c.font = `${current?.[1] ?? ''}${size}px ${current?.[3] ?? 'sans-serif'}`;
        },
        textAlign(align, baseline) { c.textAlign = align; if (baseline !== undefined)
            c.textBaseline = baseline; },
        text(value, x, y, maxWidth) {
            if (maxWidth === undefined) {
                if (fill)
                    c.fillText(value, x, y);
                if (stroke)
                    c.strokeText(value, x, y);
            }
            else {
                if (fill)
                    c.fillText(value, x, y, maxWidth);
                if (stroke)
                    c.strokeText(value, x, y, maxWidth);
            }
        },
        textWidth(value) { return c.measureText(value).width; },
        image(source, x, y, w, h) {
            if (w === undefined && h === undefined)
                c.drawImage(source, x, y);
            else if (w !== undefined && h !== undefined)
                c.drawImage(source, x, y, w, h);
            else
                throw new Error('draw.image() requires both width and height, or neither');
        },
        linearGradient(x1, y1, x2, y2, stops) { return addStops(c.createLinearGradient(x1, y1, x2, y2), stops); },
        radialGradient(x, y, radius, stops, innerRadius = 0) { return addStops(c.createRadialGradient(x, y, innerRadius, x, y, radius), stops); },
        conicGradient(x, y, angle, stops) { return addStops(c.createConicGradient(angle, x, y), stops); },
    });
    return { draw, reset() { fill = true; stroke = false; stack.length = 0; } };
}
