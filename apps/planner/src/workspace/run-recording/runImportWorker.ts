import { catalog } from '@run-planner/hades2-catalog';

import {
  answerRunImportRequest,
  type RunImportRequest,
  type RunImportResponse,
} from './runImportProtocol';

// Building and importing a run record runs here so the planner stays responsive.
self.onmessage = (message: MessageEvent<RunImportRequest>) => {
  const { id } = message.data;
  const post = (response: RunImportResponse) => self.postMessage(response);
  post(answerRunImportRequest(catalog, message.data, (update) => post({ id, update })));
};
