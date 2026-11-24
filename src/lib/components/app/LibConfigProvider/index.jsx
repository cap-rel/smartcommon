import { useEffect } from "react";

import { I18nextProvider } from "lib/components";
import { setLogBufferEnabled } from "lib/utils/functions/consoleLogs";
import { setNetworkErrorBufferEnabled } from "lib/utils/functions/networkErrors";

import { LibConfigContext } from "./context";
import { propTypes } from "./props";

export const LibConfigProvider = (props) => {
  const { children, value } = props;

  // The feedback log ring buffer is opt-out: libConfig.feedback.logBuffer
  // set to false disables it (and drains it). Default: enabled.
  const logBuffer = value?.feedback?.logBuffer;
  useEffect(() => {
    setLogBufferEnabled(logBuffer !== false);
  }, [logBuffer]);

  // Same opt-out for the recent network errors joined to a report:
  // libConfig.feedback.networkErrors set to false disables them.
  const networkErrors = value?.feedback?.networkErrors;
  useEffect(() => {
    setNetworkErrorBufferEnabled(networkErrors !== false);
  }, [networkErrors]);

  return (
    <LibConfigContext.Provider value={value}>
      {children}
    </LibConfigContext.Provider>
  );
};

LibConfigProvider.propTypes = propTypes;
