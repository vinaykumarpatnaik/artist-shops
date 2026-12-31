import '../../src/ui/tokens.css';
import '../../src/ui/ui.css';
import '../../src/studio/studio.css';
import { StudioRoutes } from '../../src/studio/index.tsx';
import { start } from '../../src/studio/staff/start.tsx';

start('studio', <StudioRoutes />);
