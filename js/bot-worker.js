// Thinks for the computer players in the background, so that the page never freezes.
import { chooseMove } from '../supabase/functions/_shared/level.js';
onmessage = ({ data: { id, view, level } }) => postMessage({ id, move: chooseMove(view, level) });
