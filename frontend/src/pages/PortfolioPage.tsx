import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useExchangeStore } from '../store/useExchangeStore';
import { formatMoney, formatNumber, formatSignedMoney, formatSignedPct } from '../utils/format';
import { EChartBox } from '../components/shared/EChartBox';

export const PortfolioPage: React.FC = () => {
  const navigate = useNavigate();
  const portfolio = useExchangeStore((s) => s.portfolio);
  const setSelectedSymbol = useExchangeStore((s) => s.setSelectedSymbol);
  const [chartMode, setChartMode] = useState<'equity' | 'pnl'>('equity');

  const perfOption = useMemo(() => {
    if (!portfolio) return {};
    if (chartMode === 'equity') {
      return {
        animation: false,
        backgroundColor: '#07090D',
        grid: { top: 18, right: 56, bottom: 26, left: 10 },
        tooltip: {
          trigger: 'axis',
          backgroundColor: '#151B24',
          borderColor: '#2D3137',
          textStyle: { color: '#DFE2EB', fontFamily: 'JetBrains Mono', fontSize: 11 },
        },
        xAxis: {
          type: 'category',
          data: portfolio.equity_curve.map((d) => d.label),
          axisLine: { lineStyle: { color: '#1F2937' } },
          axisLabel: { color: '#8D9199', fontFamily: 'JetBrains Mono', fontSize: 10 },
        },
        yAxis: {
          type: 'value',
          position: 'right',
          scale: true,
          splitLine: { lineStyle: { color: '#1F2937' } },
          axisLabel: {
            color: '#8D9199',
            fontFamily: 'JetBrains Mono',
            fontSize: 10,
            formatter: (v: number) => `$${(v / 1_000_000).toFixed(2)}M`,
          },
        },
        series: [
          {
            name: 'Equity',
            type: 'line',
            smooth: false,
            symbol: 'circle',
            symbolSize: 4,
            lineStyle: { color: '#00B8D9', width: 2 },
            itemStyle: { color: '#00B8D9' },
            data: portfolio.equity_curve.map((d) => d.value),
          },
        ],
      };
    }

    return {
      animation: false,
      backgroundColor: '#07090D',
      grid: { top: 18, right: 56, bottom: 26, left: 10 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#151B24',
        borderColor: '#2D3137',
        textStyle: { color: '#DFE2EB', fontFamily: 'JetBrains Mono', fontSize: 11 },
      },
      xAxis: {
        type: 'category',
        data: portfolio.daily_pnl_bars.map((d) => d.label),
        axisLine: { lineStyle: { color: '#2D3137' } },
        axisLabel: { color: '#8D9199', fontFamily: 'JetBrains Mono', fontSize: 10 },
      },
      yAxis: {
        type: 'value',
        position: 'right',
        splitLine: { lineStyle: { color: '#1F2937' } },
        axisLabel: {
          color: '#8D9199',
          fontFamily: 'JetBrains Mono',
          fontSize: 10,
          formatter: (v: number) => `${v >= 0 ? '+' : '-'}$${Math.round(Math.abs(v) / 1000)}K`,
        },
      },
      series: [
        {
          name: 'Daily P&L',
          type: 'bar',
          barWidth: '55%',
          data: portfolio.daily_pnl_bars.map((d) => ({
            value: d.value,
            itemStyle: { color: d.value >= 0 ? '#00C875' : '#F23645', borderRadius: 1 },
          })),
        },
      ],
    };
  }, [portfolio, chartMode]);

  const donutOption = useMemo(() => {
    if (!portfolio) return {};
    return {
      animation: false,
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'item',
        backgroundColor: '#151B24',
        borderColor: '#2D3137',
        textStyle: { color: '#DFE2EB', fontFamily: 'JetBrains Mono', fontSize: 11 },
        formatter: '{b}: ${c} ({d}%)',
      },
      series: [
        {
          type: 'pie',
          radius: ['62%', '84%'],
          avoidLabelOverlap: false,
          label: { show: false },
          emphasis: { scale: false },
          data: portfolio.allocation.map((s) => ({
            name: s.label,
            value: s.value_usd,
            itemStyle: { color: s.color },
          })),
        },
      ],
    };
  }, [portfolio]);

  return (
    <div className="flex-1 min-w-0 p-gutter-md flex flex-col gap-gutter-md bg-canvas">
      {/* Row 1: 4 Portfolio KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch">
        <article className="h-full bg-surface border border-border rounded-md p-gutter-md flex flex-col justify-between gap-1">
          <h2 className="font-label text-label-xs text-on-surface-variant uppercase">Total Portfolio Value</h2>
          <p className="font-kpi text-kpi-lg text-on-surface tabular-nums">
            {formatMoney(portfolio?.total_value_usd ?? 1482465.0, 'USD')}
          </p>
        </article>
        <article className="h-full bg-surface border border-border rounded-md p-gutter-md flex flex-col justify-between gap-1">
          <h2 className="font-label text-label-xs text-on-surface-variant uppercase">Available Cash</h2>
          <p className="font-kpi text-kpi-lg text-on-surface tabular-nums">
            {formatMoney(portfolio?.available_cash_usd ?? 264012.0, 'USD')}
          </p>
        </article>
        <article className="h-full bg-surface border border-border rounded-md p-gutter-md flex flex-col justify-between gap-1">
          <h2 className="font-label text-label-xs text-on-surface-variant uppercase">Invested Value</h2>
          <p className="font-kpi text-kpi-lg text-on-surface tabular-nums">
            {formatMoney(portfolio?.invested_value_usd ?? 1218453.0, 'USD')}
          </p>
        </article>
        <article className="h-full bg-surface border border-border rounded-md p-gutter-md flex flex-col justify-between gap-1">
          <h2 className="font-label text-label-xs text-on-surface-variant uppercase">Overall Returns</h2>
          <div className="flex items-baseline gap-gutter-sm flex-wrap">
            <p
              className={`font-kpi text-kpi-lg tabular-nums ${
                (portfolio?.overall_return_usd ?? 0) >= 0 ? 'text-bull' : 'text-bear'
              }`}
            >
              {formatSignedMoney(portfolio?.overall_return_usd ?? 194210.4, 'USD')}
            </p>
            <span
              className={`font-mono text-mono-sm tabular-nums ${
                (portfolio?.overall_return_pct ?? 0) >= 0 ? 'text-bull' : 'text-bear'
              }`}
            >
              ({formatSignedPct(portfolio?.overall_return_pct ?? 18.96)})
            </span>
          </div>
        </article>
      </section>

      {/* Row 2: 50/50 Split — Performance Chart + Asset Allocation Donut */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md items-stretch">
        <article className="bg-surface border border-border rounded-md p-gutter-md flex flex-col gap-gutter-sm">
          <header className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-border pb-gutter-sm">
            <div className="flex flex-col gap-0.5">
              <h2 className="font-headline text-title-sm text-on-surface">
                Portfolio Performance &amp; P&amp;L Analysis
              </h2>
              <span className="font-mono text-mono-xs text-on-surface-variant tabular-nums">
                YTD SHARPE: {portfolio?.sharpe_ytd.toFixed(2) ?? '2.14'} • MAX DD:{' '}
                {portfolio?.max_drawdown_pct.toFixed(2) ?? '-4.12'}%
              </span>
            </div>
            <div className="flex items-center gap-1" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={chartMode === 'equity'}
                onClick={() => setChartMode('equity')}
                className={
                  chartMode === 'equity'
                    ? 'px-2.5 py-1 rounded-sm bg-primary text-on-primary font-label text-label-xs uppercase'
                    : 'px-2.5 py-1 rounded-sm bg-surface-elevated border border-border text-on-surface-variant hover:text-on-surface font-label text-label-xs uppercase'
                }
              >
                Equity Curve
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={chartMode === 'pnl'}
                onClick={() => setChartMode('pnl')}
                className={
                  chartMode === 'pnl'
                    ? 'px-2.5 py-1 rounded-sm bg-primary text-on-primary font-label text-label-xs uppercase'
                    : 'px-2.5 py-1 rounded-sm bg-surface-elevated border border-border text-on-surface-variant hover:text-on-surface font-label text-label-xs uppercase'
                }
              >
                Daily P&amp;L Bars
              </button>
            </div>
          </header>

          <div className="h-[220px] bg-canvas border border-border rounded-sm p-gutter-xs">
            <EChartBox option={perfOption} />
          </div>
        </article>

        <article className="bg-surface border border-border rounded-md p-gutter-md flex flex-col gap-gutter-sm">
          <header className="flex items-center justify-between border-b border-border pb-gutter-sm">
            <h2 className="font-headline text-title-sm text-on-surface">Asset Allocation</h2>
            <span className="font-mono text-mono-xs text-on-surface-variant">TOP HOLDINGS BY WEIGHT %</span>
          </header>

          <div className="flex-1 grid grid-cols-1 sm:grid-cols-[180px_1fr] items-center gap-gutter-lg">
            <div className="relative w-[172px] h-[172px] mx-auto">
              <EChartBox option={donutOption} />
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-label text-[10px] text-on-surface-variant uppercase">EQUITY / CASH</span>
                <span className="font-mono text-mono-xs font-semibold text-on-surface tabular-nums">
                  {(portfolio?.equity_pct ?? 82.2).toFixed(1)}% / {(portfolio?.cash_pct ?? 17.8).toFixed(1)}%
                </span>
              </div>
            </div>

            <div className="w-full overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border">
                    <th className="py-1.5 font-label text-label-xs text-on-surface-variant uppercase">Asset</th>
                    <th className="py-1.5 font-label text-label-xs text-on-surface-variant uppercase text-right">Value</th>
                    <th className="py-1.5 font-label text-label-xs text-on-surface-variant uppercase text-right">Weight</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border font-mono text-mono-xs tabular-nums">
                  {(portfolio?.allocation || []).map((slice) => (
                    <tr key={slice.label}>
                      <td className="py-2 flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: slice.color }}
                        />
                        <span className={slice.label === 'CASH' ? 'text-on-surface-variant' : 'text-on-surface'}>
                          {slice.label}
                        </span>
                      </td>
                      <td className="py-2 text-right text-on-surface">
                        {formatMoney(slice.value_usd, 'USD')}
                      </td>
                      <td className="py-2 text-right" style={{ color: slice.color }}>
                        {slice.weight_pct.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </article>
      </section>

      {/* Row 3: Active Holdings Table */}
      <section className="bg-surface border border-border rounded-md flex flex-col">
        <header className="px-3 py-2.5 border-b border-border flex items-center justify-between">
          <h2 className="font-headline text-title-sm text-on-surface">Active Holdings</h2>
          <span className="font-mono text-mono-xs text-on-surface-variant">
            {portfolio?.holdings.length ?? 0} POSITIONS • MARK-TO-MARKET LIVE
          </span>
        </header>

        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border bg-surface-elevated">
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase">Symbol</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">Qty</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">Avg Cost</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">Current Price</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">Market Value</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">Day P&amp;L</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">Unrealized P&amp;L</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">Allocation %</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border font-mono text-mono-sm tabular-nums">
              {(portfolio?.holdings || []).map((h, i) => (
                <tr key={h.symbol} className="hover:bg-surface-elevated transition-colors duration-state-change">
                  <td className={`px-3 py-2 ${i === 0 ? 'text-primary' : 'text-on-surface'}`}>{h.symbol}</td>
                  <td className="px-3 py-2 text-on-surface text-right">{formatNumber(h.quantity)}</td>
                  <td className="px-3 py-2 text-on-surface-variant text-right">
                    {formatMoney(h.avg_cost, h.currency)}
                  </td>
                  <td className="px-3 py-2 text-on-surface text-right">
                    {formatMoney(h.current_price, h.currency)}
                  </td>
                  <td className="px-3 py-2 text-on-surface text-right">
                    {formatMoney(h.market_value_usd, 'USD')}
                  </td>
                  <td className={`px-3 py-2 text-right ${h.day_pnl_usd >= 0 ? 'text-bull' : 'text-on-bear-container'}`}>
                    {formatSignedMoney(h.day_pnl_usd, 'USD')}
                  </td>
                  <td className={`px-3 py-2 text-right ${h.unrealized_pnl_usd >= 0 ? 'text-bull' : 'text-on-bear-container'}`}>
                    {formatSignedMoney(h.unrealized_pnl_usd, 'USD')}
                  </td>
                  <td className="px-3 py-2 text-on-surface text-right">{h.allocation_pct.toFixed(1)}%</td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSymbol(h.symbol);
                        navigate(`/trade?symbol=${h.symbol}`);
                      }}
                      className="px-2.5 py-1 rounded-sm bg-surface-elevated border border-border text-primary hover:border-primary font-label text-label-xs uppercase transition-colors duration-state-change"
                    >
                      Trade
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
