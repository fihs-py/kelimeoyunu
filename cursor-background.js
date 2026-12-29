const prefersReducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
).matches;

if (!prefersReducedMotion) {
    const maxOffset = 12;
    let frameId = null;
    let pointerX = 0;
    let pointerY = 0;

    window.addEventListener("pointermove", event => {
        if (event.pointerType === "touch") return;

        pointerX = ((event.clientX / window.innerWidth) - 0.5) * maxOffset;
        pointerY = ((event.clientY / window.innerHeight) - 0.5) * maxOffset;

        if (frameId !== null) return;
        frameId = requestAnimationFrame(() => {
            document.body.style.setProperty("--dot-offset-x", `${pointerX}px`);
            document.body.style.setProperty("--dot-offset-y", `${pointerY}px`);
            frameId = null;
        });
    }, { passive: true });

    window.addEventListener("pointerleave", () => {
        if (frameId !== null) {
            cancelAnimationFrame(frameId);
            frameId = null;
        }
        document.body.style.setProperty("--dot-offset-x", "0px");
        document.body.style.setProperty("--dot-offset-y", "0px");
    });
}
