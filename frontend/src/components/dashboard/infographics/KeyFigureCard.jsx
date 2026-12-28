import { formatCurrency } from '../../../utils/chartFormatters';
import { Placeholder } from './Panel';

const describeChange = (change, lowerIsBetter) => {
  if (change.amount === 0) return { arrow: '', text: 'No change', tone: 'text-slate-600', meaning: '', link: 'from' };
  const isUp = change.amount > 0;
  const isGood = isUp !== lowerIsBetter;
  const size = change.percent === null ? formatCurrency(Math.abs(change.amount)) : `${Math.abs(change.percent).toLocaleString('en-US')}%`;
  return {
    arrow: isUp ? '↑' : '↓',
    text: `${size} ${isUp ? 'more' : 'less'}`,
    tone: isGood ? 'text-emerald-700' : 'text-rose-700',
    meaning: isGood ? ' (good)' : ' (bad)',
    link: 'than'
  };
};

/** Infographic 1: a large number with its change against an equally long earlier period */
export default function KeyFigureCard({ label, figure, comparisonLabel, lowerIsBetter = false, failed = false }) {
  const value = figure && Math.round(figure.value).toLocaleString('en-US');
  const change = figure?.change && describeChange(figure.change, lowerIsBetter);

  return (
    <section aria-label={label} className="@container min-w-0 rounded-[12px] border border-slate-200 bg-white p-[16px]">
      <h2 className="text-[13px] font-medium leading-[18px] text-slate-600">{label}</h2>
      <div className="mt-[8px] flex h-[32px] items-center">
        {figure ? (
          <p
            className="whitespace-nowrap font-semibold leading-none tracking-tight text-slate-900"
            style={{ fontSize: `min(26px, calc(100cqi / ${((value.length + 3) * 0.6).toFixed(1)}))` }}
          >
            <span className="mr-[4px] text-[0.55em] font-medium tracking-normal text-slate-500">Rs.</span>{value}
          </p>
        ) : failed ? <p className="text-[13px] text-slate-700">Could not load</p> : <Placeholder className="h-[26px] w-3/4" />}
      </div>
      <div className="mt-[8px] min-h-[32px] text-[12px] leading-[16px] text-slate-500">
        {!figure && !failed && <Placeholder className="h-[12px] w-full" />}
        {change && (
          <p>
            <span className={`font-semibold ${change.tone}`}>
              {change.arrow && <span aria-hidden="true">{change.arrow} </span>}{change.text}
              <span className="sr-only">{change.meaning}</span>
            </span>{' '}
            {change.link} {comparisonLabel}
          </p>
        )}
        {figure && !change && <p>All records, so there is no earlier period</p>}
      </div>
    </section>
  );
}
