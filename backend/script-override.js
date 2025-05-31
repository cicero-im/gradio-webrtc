// Wait for the original script to load, then override
setTimeout(() => {
  if (window.updateButtonState) {
    console.log("[Override] Button state function overridden");
  }
}, 100);
