/**
 * Backtest Module
 * 
 * Historical validation of Anomaly Atlas behavior.
 */

// Route drift backtest (Suez Canal 2021)
export * from './backtest-config';
export * from './backtest-data-generator';
export * from './backtest-runner';
export * from './execute-suez-backtest';

// Port dwell backtest (LA Port Congestion 2021)
export * from './port-dwell-backtest-config';
export * from './execute-port-dwell-backtest';

// Multi-signal agreement backtest
export * from './agreement-backtest-config';
export * from './execute-agreement-backtest';

// Agriculture backtest (2012 US Drought)
export * from './agriculture-backtest-config';
export * from './execute-agriculture-backtest';

