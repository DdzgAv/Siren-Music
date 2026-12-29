<template>
  <div class="none-canvas">
    <svg aria-hidden="true" width="100%" height="100%">
      <line x1="3%" y1="96%" x2="43%" y2="56.85%" pathLength="1" />
      <line x1="97%" y1="4%" x2="57%" y2="43.15%" pathLength="1" />
    </svg>
    <span class="none-word">NONE</span>
  </div>
</template>

<style scoped>
.none-canvas {
  position: absolute;
  inset: 4% 2%;
  display: grid;
  place-items: center;
  pointer-events: none;
}
svg {
  position: absolute;
  inset: 0;
}
line {
  stroke: #9099a4;
  stroke-width: 0.75;
  stroke-dasharray: 1;
}
.none-canvas::before,
.none-canvas::after {
  content: '';
  position: absolute;
  width: 7px;
  height: 7px;
  border: 1px solid var(--steel);
}
.none-canvas::before {
  bottom: 0;
  left: 0;
}
.none-canvas::after {
  right: 0;
  top: 0;
}
.none-word {
  font: 700 12px/1 var(--font-display);
  letter-spacing: 0.025em;
}
@media (prefers-reduced-motion: no-preference) {
  line {
    animation: draw 480ms cubic-bezier(0.22, 0.65, 0.28, 1) both;
  }
  .none-word {
    animation: reveal 220ms 260ms ease-out both;
  }
  .none-canvas::before,
  .none-canvas::after {
    animation: reveal 150ms ease-out both;
  }
}
@keyframes draw {
  from {
    stroke-dashoffset: 1;
  }
  to {
    stroke-dashoffset: 0;
  }
}
@keyframes reveal {
  from {
    opacity: 0;
    transform: scale(0.88);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}
</style>
