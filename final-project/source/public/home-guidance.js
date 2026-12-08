export function createHomeGuidance({ study, hint, home, canvas }) {
  let timer, planting = false, instructionComplete = false;
  const quiet = () => {
    if (planting && !instructionComplete) return;
    study.dataset.guidance = 'quiet'; delete home.dataset.intro;
  };
  const show = (duration = 6000) => {
    clearTimeout(timer); study.dataset.guidance = 'visible';
    if (!planting || instructionComplete) timer = setTimeout(quiet, duration);
  };
  const interaction = () => { if (!planting) quiet(); };
  const observer = new MutationObserver(() => {
    if (!planting || !instructionComplete) show(5200);
  });
  observer.observe(hint, { childList: true, characterData: true, subtree: true });
  home.dataset.intro = 'true'; show();
  canvas.addEventListener('pointerdown', interaction);
  home.addEventListener('click', interaction);
  return {
    show,
    interaction,
    beginPlant() {
      planting = true; instructionComplete = false; delete home.dataset.intro; show();
    },
    finishPlantInteraction() {
      if (!planting || instructionComplete) return;
      instructionComplete = true; show(2400);
    },
    endPlant() {
      planting = false; instructionComplete = false; clearTimeout(timer); quiet();
    },
    dispose() { clearTimeout(timer); observer.disconnect(); canvas.removeEventListener('pointerdown', interaction); home.removeEventListener('click', interaction); }
  };
}
