// Entry: Open Sans (the only Groupe Ouellet typeface; charts draw in it too), the library's styles, then the app's, then the app.
import '@fontsource/open-sans/400.css';
import '@fontsource/open-sans/600.css';
import '@fontsource/open-sans/700.css';
import '@astrato-io/visualizations/styles.css';
import './styles.css';

// Charts draw text on canvas: wait for the faces before the app mounts anything.
Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 3000))]).then(() => import('./app.js'));
