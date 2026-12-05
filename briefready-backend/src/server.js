import { createApp } from './app.js';
import { logger } from './utils/logger.js';

const { app, config } = createApp();

if (config.rawMockRequested && config.isProd) {
  logger.warn('MOCK_MODE=true was ignored because NODE_ENV=production.');
}

app.listen(config.port, '0.0.0.0', () => {
  logger.info('BriefReady backend listening', {
    port: config.port,
    environment: config.nodeEnv,
    provider: config.provider,
    model: config.model,
    aiConfigured: config.hasApiKey,
    dbConfigured: config.hasDatabase,
    mockMode: config.mockMode,
  });
});

