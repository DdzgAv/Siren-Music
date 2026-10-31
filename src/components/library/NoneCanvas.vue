<script setup lang="ts">
</script>

<template>
  <div class="none-canvas">
    <svg class="none-svg" viewBox="0 0 1000 600" preserveAspectRatio="none" aria-hidden="true">
      <line class="none-seg seg-a" x1="40" y1="540" x2="452" y2="322" pathLength="1" />
      <line class="none-seg seg-b" x1="548" y1="278" x2="960" y2="60" pathLength="1" />
    </svg>

    <span class="none-word"><span>NONE</span></span>
  </div>
</template>

<style scoped>
.none-canvas {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}






.none-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}

.none-seg {
  stroke: #cbd5e1;
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  animation: none-draw 0.9s cubic-bezier(0.22, 0.61, 0.36, 1) forwards;
}

.seg-b {
  animation-delay: 0.24s;
}

.none-word {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-family: var(--font-display);
  font-size: 12px;
  letter-spacing: 0.4em;
  opacity: 0;
  animation: none-word-in 0.55s 0.42s cubic-bezier(0.22, 0.61, 0.36, 1) forwards;
}

.none-word span {
  padding: 0 18px;
  background: var(--bg);
  transform: translateX(0.2em);
}

@keyframes none-draw {
  to {
    stroke-dashoffset: 0;
  }
}

@keyframes none-word-in {
  from {
    opacity: 0;
    letter-spacing: 0.5em;
    transform: translateY(4px);
  }

  to {
    opacity: 1;
    letter-spacing: 0.22em;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .none-seg,
  .none-word {
    animation: none;
    opacity: 1;
    stroke-dashoffset: 0;
  }
}
</style>
