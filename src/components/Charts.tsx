import { useEffect, useRef } from 'react';
import {
  ArcElement,
  BarController,
  BarElement,
  CategoryScale,
  Chart,
  DoughnutController,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js';

Chart.register(
  BarController,
  BarElement,
  DoughnutController,
  ArcElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend
);

Chart.defaults.font.family = '"Public Sans", system-ui, sans-serif';
Chart.defaults.color = '#4b6165';

export function SevenDayAdherenceChart({
  data,
}: {
  data: Array<{ label: string; given: number; missed: number; refused: number; pending: number }>;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    const chart = new Chart(canvasRef.current, {
      type: 'bar',
      data: {
        labels: data.map((d) => d.label),
        datasets: [
          {
            label: 'Given',
            data: data.map((d) => d.given),
            backgroundColor: '#0f6b6e',
            borderRadius: 4,
            maxBarThickness: 36,
          },
          {
            label: 'Pending',
            data: data.map((d) => d.pending),
            backgroundColor: '#d99326',
            borderRadius: 4,
            maxBarThickness: 36,
          },
          {
            label: 'Missed',
            data: data.map((d) => d.missed),
            backgroundColor: '#c43b3b',
            borderRadius: 4,
            maxBarThickness: 36,
          },
          {
            label: 'Refused',
            data: data.map((d) => d.refused),
            backgroundColor: '#7a2b2b',
            borderRadius: 4,
            maxBarThickness: 36,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              boxWidth: 12,
              boxHeight: 12,
              padding: 16,
              font: { size: 13 },
            },
          },
          tooltip: {
            mode: 'index',
            intersect: false,
          },
        },
        scales: {
          x: {
            stacked: true,
            grid: { display: false },
          },
          y: {
            stacked: true,
            beginAtZero: true,
            ticks: { precision: 0 },
            grid: { color: '#ece6da' },
          },
        },
      },
    });
    return () => chart.destroy();
  }, [data]);

  return (
    <div className="relative h-64 w-full">
      <canvas ref={canvasRef} aria-label="7-day medication dose trend chart" />
    </div>
  );
}

export function TodayBreakdownChart({
  given,
  pending,
  missed,
  refused,
}: {
  given: number;
  pending: number;
  missed: number;
  refused: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const total = given + pending + missed + refused;

  useEffect(() => {
    if (!canvasRef.current) return;
    const chart = new Chart(canvasRef.current, {
      type: 'doughnut',
      data: {
        labels: ['Given', 'Pending', 'Missed', 'Refused'],
        datasets: [
          {
            data: total === 0 ? [1] : [given, pending, missed, refused],
            backgroundColor:
              total === 0 ? ['#e4ddd0'] : ['#0f6b6e', '#d99326', '#c43b3b', '#7a2b2b'],
            borderWidth: 2,
            borderColor: '#fffdf9',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '64%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              boxWidth: 12,
              boxHeight: 12,
              padding: 14,
              font: { size: 13 },
            },
          },
          tooltip: {
            enabled: total > 0,
          },
        },
      },
    });
    return () => chart.destroy();
  }, [given, pending, missed, refused, total]);

  return (
    <div className="relative h-64 w-full flex items-center justify-center">
      <canvas ref={canvasRef} aria-label="Today's dose status breakdown chart" />
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-9">
        <span className="font-mono text-2xl font-semibold text-ink tabular-nums">{total}</span>
        <span className="text-xs text-ink-muted">scheduled</span>
      </div>
    </div>
  );
}

export function StockStatusChart({
  data,
}: {
  data: Array<{ label: string; count: number }>;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    const chart = new Chart(canvasRef.current, {
      type: 'bar',
      data: {
        labels: data.map((d) => d.label),
        datasets: [
          {
            label: 'Medicines',
            data: data.map((d) => d.count),
            backgroundColor: ['#0f6b6e', '#d99326', '#c43b3b'],
            borderRadius: 5,
            maxBarThickness: 28,
          },
        ],
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
        },
        scales: {
          x: {
            beginAtZero: true,
            ticks: { precision: 0 },
            grid: { color: '#ece6da' },
          },
          y: {
            grid: { display: false },
          },
        },
      },
    });
    return () => chart.destroy();
  }, [data]);

  return (
    <div className="relative h-44 w-full">
      <canvas ref={canvasRef} aria-label="Medicine stock status chart" />
    </div>
  );
}
