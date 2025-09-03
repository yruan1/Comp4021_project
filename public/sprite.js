// This function defines a Sprite module.
// - `ctx` - A canvas context for drawing
// - `x` - The initial x position of the sprite
// - `y` - The initial y position of the sprite
const Sprite = function(ctx, x, y) {

    // This is the image object for the sprite sheet.
    const sheet = new Image();

    // This is an object containing the sprite sequence information:
    let sequence = { x: 0, y: 0, width: 20, height: 20, count: 1, timing: 0, loop: false };

    // Current animation frame index
    let index = 0;

    // Scaling factor for drawing
    let scale = 1;

    // Shadow scaling
    let shadowScale = { x: 1, y: 0.25 };

    // Time tracking for animation
    let lastUpdate = 0;

    // Set the sprite sheet image source
    const useSheet = function(spriteSheet) {
        sheet.src = spriteSheet;
        return this;
    };

    // Check if the image is fully loaded
    const isReady = function() {
        return sheet.complete && sheet.naturalHeight !== 0;
    };

    const getXY = function() {
        return { x, y };
    };

    const setXY = function(xvalue, yvalue) {
        [x, y] = [xvalue, yvalue];
        return this;
    };

    const setSequence = function(newSequence) {
        sequence = newSequence;
        index = 0;
        lastUpdate = 0;
        return this;
    };

    const setScale = function(value) {
        scale = value;
        return this;
    };

    const setShadowScale = function(value) {
        shadowScale = value;
        return this;
    };

    const getDisplaySize = function() {
        const scaledWidth = sequence.width * scale;
        const scaledHeight = sequence.height * scale;
        return { width: scaledWidth, height: scaledHeight };
    };

    const getBoundingBox = function() {
        const size = getDisplaySize();
        const top = y - size.height / 2;
        const left = x - size.width / 2;
        const bottom = y + size.height / 2;
        const right = x + size.width / 2;
        return BoundingBox(ctx, top, left, bottom, right);
    };

    const drawShadow = function() {
        ctx.save();

        const size = getDisplaySize();
        const shadowWidth = size.width * shadowScale.x;
        const shadowHeight = size.height * shadowScale.y;

        ctx.fillStyle = "black";
        ctx.globalAlpha = 0.6;
        ctx.beginPath();
        ctx.ellipse(x, y + size.height / 2,
                    shadowWidth / 2, shadowHeight / 2, 0, 0, 2 * Math.PI);
        ctx.fill();

        ctx.restore();
    };

    const drawSprite = function() {
        ctx.save();

        const size = getDisplaySize();
        ctx.globalAlpha = 1.0;
        ctx.drawImage(
            sheet,
            sequence.x + index * sequence.width, sequence.y,
            sequence.width, sequence.height,
            parseInt(x - size.width / 2), parseInt(y - size.height / 2),
            size.width, size.height
        );

        ctx.restore();
    };

    const draw = function() {
        if (isReady()) {
            drawShadow();
            drawSprite();
        }
        return this;
    };

    const update = function(time) {
        // Only update animation if timing > 0 (animated sequence)
        if (sequence.timing > 0 && sequence.count > 1) {
            if (time - lastUpdate > sequence.timing) {
                index = (index + 1) % sequence.count;
                lastUpdate = time;
            }
        } else {
            // For static frames (timing=0), ensure we show the first frame
            index = 0;
        }
        
        return this;
    };

    return {
        useSheet: useSheet,
        getXY: getXY,
        setXY: setXY,
        setSequence: setSequence,
        setScale: setScale,
        setShadowScale: setShadowScale,
        getDisplaySize: getDisplaySize,
        getBoundingBox: getBoundingBox,
        isReady: isReady,
        draw: draw,
        update: update
    };
};