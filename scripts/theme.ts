// Keep the preview CSP hash in sync with the exact inline script.
export const themeInit = `try{const theme=localStorage.getItem("theme");if(theme==="light"||theme==="dark")document.documentElement.dataset.theme=theme}catch{}`;
