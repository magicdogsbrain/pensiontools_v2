/**
 * State in, page out. Picks the screen the route names and draws it inside the one Shell (so the frame, and the
 * keyboard focus it manages, persist from screen to screen). No arithmetic, no state of its own.
 */
import { Shell } from './components/index.js';
import { SCREENS } from './screens/index.js';
import { screenName } from './router/routes.js';
import { upToDateView } from './state/select.js';
import { UpToDateScreen } from './screens/UpToDateScreen.jsx';

export function App({ state, dispatch }) {
  // "Bring your plans up to date" (7.25.0): while it is shown, it is the page, whatever the address (no way round it)
  const asking = !!upToDateView(state);
  const name = asking ? 'upToDate' : screenName(state.route);
  const screen = asking ? UpToDateScreen : SCREENS[name] || SCREENS.front;
  const { question = null, rail = false, full = false, view = null, content } = screen(state, dispatch);
  return (
    <Shell state={state} dispatch={dispatch} name={name} question={question} rail={rail} full={full} view={view}>
      {content}
    </Shell>
  );
}
