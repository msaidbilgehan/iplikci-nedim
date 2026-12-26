// Before the pictures: the tests' demo data folder, looked at on the day it was made for (servis.py).

import { startDemo } from "../global-setup";
import { PORT } from "../service";

export default (): Promise<void> => startDemo((home) => ["python", "e2e/gorseller/servis.py", home, String(PORT)]);
