// The Mastra instance: registers the app's agents and workflows so they run
// with shared logging/observability configuration.

import { Mastra } from '@mastra/core/mastra';
import { outlineWorkflow, documentWorkflow } from './workflows';

export const mastra = new Mastra({
  workflows: { outlineWorkflow, documentWorkflow },
  logger: false, // the app logs its own step diagnostics to dev.log
});

export { outlineWorkflow, documentWorkflow, runOutlineWorkflow, runDocumentWorkflow } from './workflows';
