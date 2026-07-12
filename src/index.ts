import app from './app';
import { env } from './config/env';

const port = env.PORT;

// Bootstrap HTTP server
app.listen(port, () => {
  console.log(`Server running on http://localhost:${port}`);
});
