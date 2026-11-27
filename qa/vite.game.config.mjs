// QA-only dev server for qa/game.py: no HMR, so edits other people make mid-run cannot reload the page.
export default { base: './', server: { hmr: false } };
