import { Button, Notice } from '../../ui/index.tsx';

/** Someone else saved the same thing first. Nothing typed is thrown away until the person says so. */
export function Changed({ busy, onMine, onTheirs }: { busy: boolean; onMine(): void; onTheirs(): void }) {
  return (
    <Notice tone="warn" title="This was changed somewhere else while you had it open.">
      <p>What you typed is still here. Save it over the newer version, or drop it and see the newer version.</p>
      <div className="buttons"><Button look="quiet" busy={busy} onClick={onMine}>Save mine</Button><Button look="quiet" busy={busy} onClick={onTheirs}>See the newer one</Button></div>
    </Notice>
  );
}
