import { Go, usePage } from '../shared/side.tsx';

export function Missing({ title = 'This page isn’t on the wall.', words = 'The address may be old or mistyped.' }: { title?: string; words?: string }) {
  usePage('Not found');
  return <div className="wrap page"><h1 tabIndex={-1}>{title}</h1><p className="lede">{words}</p><p><Go className="button" to="/">Look at the art</Go></p></div>;
}
