import { useState, useEffect, useRef } from "react";
import { AreaChart, Area, Tooltip, ResponsiveContainer } from "recharts";
import { motion } from "framer-motion";
import { useUser } from "../context/UserContext";
import { MarketStreamClient, type WsConnectionState } from "../lib/marketSocket";

type ChartPoint = { time: string; price: number };

export const StockChart = ({ onNavigate }: { onNavigate?: () => void }) => {
  const [chartData, setChartData] = useState<ChartPoint[]>([]);
  const [meta, setMeta] = useState({ price: 0, prevClose: 0, change: 0, symbol: "AAPL", name: "Apple Inc." });
  const [wsState, setWsState] = useState<WsConnectionState>("connecting");
  const [loading, setLoading] = useState(true);
  const streamRef = useRef<MarketStreamClient | null>(null);
  const { getCurrencySymbol } = useUser();

  useEffect(() => {
    const stream = new MarketStreamClient("AAPL", (tick, state) => {
      setWsState(state);
      setMeta(prev => {
        const basePrev = prev.prevClose || tick.price;
        const changePercent = basePrev > 0 ? ((tick.price - basePrev) / basePrev) * 100 : prev.change;
        return {
          ...prev,
          price: tick.price,
          change: changePercent,
        };
      });
      setChartData(prev => {
        if (prev.length === 0) return prev;
        const now = new Date(tick.timestamp);
        const label = `${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`;
        const updated = [...prev.slice(-79), { time: label, price: tick.price }];
        return updated;
      });
    });
    streamRef.current = stream;

    const fetchChart = async () => {
      try {
        const res = await fetch("/api/finance/v8/finance/chart/AAPL?interval=5m&range=1d");
        const json = await res.json();

        if (json.chart && json.chart.result) {
          const result = json.chart.result[0];
          const quotes = result.indicators.quote[0];
          const timestamps = result.timestamp || [];

          const formattedData = timestamps
            .map((t: number, i: number) => {
              const date = new Date(t * 1000);
              return {
                time: `${date.getHours().toString().padStart(2, "0")}:${date.getMinutes().toString().padStart(2, "0")}`,
                price: quotes.close[i],
              };
            })
            .filter((d: any) => d.price !== null && d.price !== undefined);

          setChartData(formattedData);

          const currentPrice = result.meta.regularMarketPrice;
          const previousClose = result.meta.chartPreviousClose || currentPrice;
          const changePercent = ((currentPrice - previousClose) / previousClose) * 100;

          setMeta({
            price: currentPrice,
            prevClose: previousClose,
            change: changePercent,
            symbol: result.meta.symbol || "AAPL",
            name: "Apple Inc.",
          });
          stream.setSeedPrice(currentPrice);
        }
      } catch (err) {
        console.error("Chart fetch error", err);
      } finally {
        setLoading(false);
        stream.connect();
      }
    };

    fetchChart();

    return () => {
      stream.disconnect();
    };
  }, []);

  const isPositive = meta.change >= 0;
  const strokeColor = isPositive ? "#22c55e" : "#ef4444";

  return (
    <div className="w-full h-full min-h-[150px] flex flex-col justify-end mt-4">
      {loading ? (
        <div className="flex-1 w-full h-full flex flex-col justify-between animate-pulse">
          <div className="flex justify-between items-baseline mb-2 px-2">
            <div>
              <div className="h-6 w-16 bg-neutral-800 rounded mb-2" />
              <div className="h-4 w-24 bg-neutral-800 rounded" />
            </div>
            <div className="flex flex-col items-end">
              <div className="h-6 w-20 bg-neutral-800 rounded mb-2" />
              <div className="h-4 w-12 bg-neutral-800 rounded" />
            </div>
          </div>
          <div className="flex-1 w-full bg-neutral-800/50 rounded-lg mt-4" />
        </div>
      ) : (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.8 }}
          className="flex-1 flex flex-col w-full h-full"
        >
          <div className="flex justify-between items-baseline mb-4 px-2">
            <div className="cursor-pointer group" onClick={onNavigate}>
              <div className="flex items-center gap-2">
                <h3 className="text-xl font-bold text-foreground group-hover:text-primary transition-colors flex items-center gap-1.5">
                  {meta.symbol}
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                    <polyline points="15 3 21 3 21 9"></polyline>
                    <line x1="10" y1="14" x2="21" y2="3"></line>
                  </svg>
                </h3>
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  {wsState === "reconnecting" ? "WS Reconnecting" : "LIVE WS • 60FPS"}
                </span>
              </div>
              <p className="text-sm text-muted-foreground group-hover:text-muted-foreground transition-colors">
                {meta.name} - View Analysis
              </p>
            </div>
            <div className="text-right">
              <motion.h3
                key={meta.price}
                initial={{ y: -3 }}
                animate={{ y: 0 }}
                className={`text-2xl font-bold ${isPositive ? "text-success" : "text-danger"}`}
              >
                {getCurrencySymbol()}
                {meta.price.toFixed(2)}
              </motion.h3>
              <p className={`text-sm font-medium ${isPositive ? "text-success" : "text-danger"}`}>
                {isPositive ? "+" : ""}
                {meta.change.toFixed(2)}%
              </p>
            </div>
          </div>
          <div className="flex-1 w-full h-full min-h-[100px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 0, right: 0, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorPrice" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={strokeColor} stopOpacity={0.4} />
                    <stop offset="95%" stopColor={strokeColor} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <Tooltip
                  contentStyle={{ backgroundColor: "#13131a", borderColor: "#2e2e3e", borderRadius: "8px" }}
                  itemStyle={{ color: strokeColor }}
                  labelStyle={{ color: "#a3a3a3", marginBottom: "4px" }}
                />
                <Area
                  type="monotone"
                  dataKey="price"
                  stroke={strokeColor}
                  strokeWidth={3}
                  fillOpacity={1}
                  fill="url(#colorPrice)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </motion.div>
      )}
    </div>
  );
};
