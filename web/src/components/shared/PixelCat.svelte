<!-- Pixel the cat (favicon.svg, 10 × 10) with a mood drawn over it: a few changed pixels, plus a small sign
     outside the head (z, ?, drop, anger mark). Decorative: the text next to it says what happened.
     Moods: idle blinks, sleepy dozes, lost looks around, grumpy huffs, scared shivers. -->
<script lang="ts">
  export type Mood = 'idle' | 'sleepy' | 'lost' | 'grumpy' | 'scared'

  type Props = { mood?: Mood; size?: number }
  const { mood = 'idle', size = 64 }: Props = $props()
</script>

<span class={['cat', mood]} style:width={`${String(size)}px`} style:height={`${String(size)}px`} aria-hidden="true">
  <img src="/favicon.svg" alt="" width={size} height={size} />
  <!-- Same 10 × 10 grid as the favicon; the signs sit outside it (overflow visible). Palette colours only. -->
  <svg viewBox="0 0 10 10" shape-rendering="crispEdges">
    {#if mood === 'idle'}
      <path class="blink" d="M2 4h1v1h-1zM7 4h1v1h-1z" />
    {:else if mood === 'sleepy'}
      <!-- Eyes shut: the pupils turn to slits. -->
      <path fill="#a0703f" d="M2 4h1v1h-1zM7 4h1v1h-1z" />
      <path fill="#373737" d="M2 4.5h2v.5h-2zM6 4.5h2v.5h-2z" />
      <path class="z" fill="#373737" d="M10 -3h3v1h-3zM11 -2h1v1h-1zM10 -1h3v1h-3z" />
    {:else if mood === 'lost'}
      <!-- The pupils dart left and right, a question mark above. -->
      <path fill="#a0703f" d="M2 4h1v1h-1zM7 4h1v1h-1z" />
      <path class="look" fill="#000" d="M2 4h1v1h-1zM7 4h1v1h-1z" />
      <path class="ask" fill="#373737" d="M10 -5h3v1h-3zM12 -4h1v1h-1zM11 -3h1v1h-1zM11 -1h1v1h-1z" />
    {:else if mood === 'grumpy'}
      <!-- Brows drawn in over the eyes, an anger mark in the corner. -->
      <path fill="#000" d="M2 3h2v1h-2zM6 3h2v1h-2z" />
      <path class="mark" fill="#e52521" d="M10 -2h1v1h-1zM12 -2h1v1h-1zM11 -1h1v1h-1zM10 0h1v1h-1zM12 0h1v1h-1z" />
    {:else}
      <!-- Eyes wide open, mouth open, a drop of sweat. -->
      <path fill="#000" d="M2 3h1v1h-1zM7 3h1v1h-1zM4 7h2v1h-2z" />
      <path class="drop" fill="#1f5bff" d="M10 1h1v2h-1z" />
    {/if}
  </svg>
</span>

<style>
  .cat {
    position: relative;
    display: block;
    flex: none;
  }
  img,
  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    overflow: visible;
    image-rendering: pixelated;
  }

  /* Idle: the eyes take the fur colour for a blink, every 4 s. */
  .blink {
    fill: transparent;
    animation: blink 4s infinite;
  }
  @keyframes blink {
    0%,
    92%,
    100% {
      fill: transparent;
    }
    94%,
    97% {
      fill: #a0703f;
    }
  }

  /* The signs move by whole grid pixels (steps), so they stay crisp. */
  .z {
    animation: doze 3s steps(1) infinite;
  }
  @keyframes doze {
    0% {
      opacity: 0;
      transform: translate(-1px, 1px);
    }
    25% {
      opacity: 1;
      transform: translate(-1px, 1px);
    }
    50% {
      transform: translate(0, 0);
    }
    75% {
      opacity: 1;
      transform: translate(1px, -1px);
    }
    100% {
      opacity: 0;
    }
  }
  .look {
    animation: look 3.2s steps(1) infinite;
  }
  @keyframes look {
    0%,
    100% {
      transform: none;
    }
    20% {
      transform: translateX(-1px);
    }
    55% {
      transform: translateX(1px);
    }
    80% {
      transform: none;
    }
  }
  .ask {
    animation: bob 1.6s steps(1) infinite;
  }
  @keyframes bob {
    50% {
      transform: translateY(-1px);
    }
  }
  /* Grumpy: a huff now and then, the whole cat shifting by one screen pixel. */
  .grumpy {
    animation: huff 3s steps(1) infinite;
  }
  @keyframes huff {
    80% {
      transform: translateX(-1px);
    }
    84% {
      transform: translateX(1px);
    }
    88%,
    100% {
      transform: none;
    }
  }
  .mark {
    animation: throb 1.5s steps(1) infinite;
  }
  @keyframes throb {
    50% {
      opacity: 0;
    }
  }
  /* Scared: a constant small shiver, and the drop slides down. */
  .scared {
    animation: shiver 0.24s steps(1) infinite;
  }
  @keyframes shiver {
    50% {
      transform: translateX(1px);
    }
  }
  .drop {
    animation: sweat 1.8s steps(1) infinite;
  }
  @keyframes sweat {
    0% {
      opacity: 1;
      transform: none;
    }
    40% {
      transform: translateY(1px);
    }
    70% {
      opacity: 1;
      transform: translateY(2px);
    }
    85%,
    100% {
      opacity: 0;
    }
  }

  /* Reduced motion: the still picture of each mood, sign included. */
  @media (prefers-reduced-motion: reduce) {
    .cat,
    .cat * {
      animation: none !important;
    }
  }
</style>
