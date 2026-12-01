import { useEffect, useRef, useState } from 'react';
import { Cpu, Play, Zap } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import type { BacktestRequest, BacktestResponse } from '../workers/backtest.worker';

export const BacktestWorkerWidget = ({ symbol }: { symbol: string }) => {
  const workerRef = useRef<Worker | null>(null);
  const [barCount, setBarCount] = useState<number>(100_000);
  const [running, setRunning] = useState<boolean>(false);
  const [result, setResult] = useState<BacktestResponse | null>(null);

  useEffect(() => {
    // Spawn dedicated background Web Worker thread
    const worker = new Worker(new URL('../workers/backtest.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (e: MessageEvent<BacktestResponse>) => {
      setResult(e.data);
      setRunning(false);
    };
    workerRef.current = worker;

    return () => {
      worker.terminate();
    };
  }, []);

  const runSimulation = (targetBars = barCount) => {
    if (!workerRef.current) return;
    setRunning(true);
    const payload: BacktestRequest = {
      symbol,
      barCount: targetBars,
      fastPeriod: 20,
      slowPeriod: 60,
      rsiOversold: 38,
      rsiOverbought: 72,
    };
    workerRef.current.postMessage(payload);
  };

  useEffect(() => {
    // Automatically run initial off-main-thread backtest whenever symbol changes
    const timer = setTimeout(() => runSimulation(barCount), 50);
    return () => clearTimeout(timer);
  }, [symbol]);

  return (
    <div className="bg-card border border-border rounded-2xl p-6 shadow-sm flex flex-col gap-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
            <Cpu size={20} />
          </div>
          <div>
            <h2 className="text-lg md:text-xl font-bold text-foreground flex items-center gap-2">
              Off-Main-Thread Quant Backtester
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30">
                Web Worker
              </span>
            </h2>
            <p className="text-xs text-muted-foreground">
              SMA(20/60) + RSI(14) Mean-Reversion Pipeline • Zero Main-Thread UI Blocking
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {[50_000, 100_000, 250_000].map(cnt => (
            <button
              key={cnt}
              type="button"
              onClick={() => {
                setBarCount(cnt);
                runSimulation(cnt);
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                barCount === cnt
                  ? 'bg-primary text-white border-primary'
                  : 'bg-card-hover text-muted-foreground border-border hover:text-foreground'
              }`}
            >
              {(cnt / 1000).toFixed(0)}k Ticks
            </button>
          ))}
          <button
            type="button"
            onClick={() => runSimulation(barCount)}
            disabled={running}
            className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-slate-950 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
          >
            <Play size={13} className="fill-slate-950" />
            {running ? 'Computing...' : 'Re-Run Worker'}
          </button>
        </div>
      </div>

      {result && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="bg-card-hover border border-emerald-500/30 rounded-xl p-3">
              <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                <Zap size={12} className="text-emerald-400" /> Worker Latency
              </span>
              <p className="text-lg font-extrabold text-emerald-400 mt-0.5">
                {result.computeMs} ms
              </p>
            </div>
            <div className="bg-card-hover border border-border rounded-xl p-3">
              <span className="text-[11px] text-muted-foreground">Strategy Return</span>
              <p
                className={`text-lg font-bold mt-0.5 ${
                  result.totalReturnPct >= 0 ? 'text-success' : 'text-danger'
                }`}
              >
                {result.totalReturnPct >= 0 ? '+' : ''}
                {result.totalReturnPct}%
              </p>
            </div>
            <div className="bg-card-hover border border-border rounded-xl p-3">
              <span className="text-[11px] text-muted-foreground">Win Rate</span>
              <p className="text-lg font-bold text-foreground mt-0.5">{result.winRatePct}%</p>
            </div>
            <div className="bg-card-hover border border-border rounded-xl p-3">
              <span className="text-[11px] text-muted-foreground">Sharpe Ratio</span>
              <p className="text-lg font-bold text-primary mt-0.5">{result.sharpeRatio}</p>
            </div>
            <div className="bg-card-hover border border-border rounded-xl p-3 col-span-2 sm:col-span-1">
              <span className="text-[11px] text-muted-foreground">Max Drawdown</span>
              <p className="text-lg font-bold text-amber-400 mt-0.5">-{result.maxDrawdownPct}%</p>
            </div>
          </div>

          <div className="h-44 w-full mt-1">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={result.equityCurve}>
                <defs>
                  <linearGradient id="workerEquityGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="step" hide />
                <YAxis domain={['auto', 'auto']} hide />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#12121a',
                    borderColor: '#27273a',
                    borderRadius: '10px',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="benchmark"
                  name="Buy & Hold"
                  stroke="#64748b"
                  strokeDasharray="4 4"
                  fillOpacity={0}
                  strokeWidth={1.5}
                />
                <Area
                  type="monotone"
                  dataKey="equity"
                  name="Worker Strategy ($)"
                  stroke="#10b981"
                  fill="url(#workerEquityGrad)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </div>
  );
};
