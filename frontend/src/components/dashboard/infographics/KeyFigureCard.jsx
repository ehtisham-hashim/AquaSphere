import { formatCount } from '../dashboardText';
import { formatCurrency } from '../../../utils/chartFormatters';
import { Placeholder } from './Panel';

const describeChange = ({ amount, percent }, lowerIsBetter, format) => {
  if (amount === 0) return { arrow: '', text: 'No change', tone: 'text-slate-600', meaning: '', link: 'from' };
  const isUp = amount > 0;
  const isGood = isUp !== lowerIsBetter;
  const size = percent === null ? format(Math.abs(amount)) : `${Math.abs(percent).toLocaleString('en-US')}%`;
  return {
    arrow: isUp ? '↑' : '↓',
    text: `${size} ${isUp ? 'more' : 'less'}`,
    tone: isGood ? 'text-emerald-700' : 'text-rose-700',
    meaning: isGood ? ' (good)' : ' (bad)',
    link: 'than'
  };
};

const NO_COMPARISON = 'Nothing to compare with in the earlier period';

/**
 * Infographic 1: a large number with its change against an equally long earlier period.
 * A figure whose value is null does not apply to the period; `missingText` says why.
 */
export default function KeyFigureCard({ label, figure, comparisonLabel, isMoney = false, lowerIsBetter = false, missingText, failed = false }) {
  const isMissing = figure?.value === null;
  const value = figure && !isMissing && (isMoney ? Math.round(figure.value).toLocaleString('en-US') : formatCount(figure.value));
  const change = figure?.change && describeChange(figure.change, lowerIsBetter, isMoney ? formatCurrency : formatCount);

  return (
    <section aria-label={label} className="@container min-w-0 rounded-[12px] border border-slate-200 bg-white p-[16px]">
      <h2 className="text-[13px] font-medium leading-[18px] text-slate-600">{label}</h2>
      <div className="mt-[8px] flex h-[32px] items-center">
        {value ? (
          <p
            className="whitespace-nowrap font-semibold leading-none tracking-tight text-slate-900"
            style={{ fontSize: `min(26px, calc(100cqi / ${((value.length + (isMoney ? 3 : 0)) * 0.6).toFixed(1)}))` }}
          >
            {isMoney && <span className="mr-[4px] text-[0.55em] font-medium tracking-normal text-slate-500">Rs.</span>}{value}
          </p>
        ) : isMissing ? <p className="text-[13px] text-slate-700">{missingText}</p>
          : failed ? <p className="text-[13px] text-slate-700">Could not load</p> : <Placeholder className="h-[26px] w-3/4" />}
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
        {value && !change && <p>{comparisonLabel ? NO_COMPARISON : 'All records, so there is no earlier period'}</p>}
      </div>
    </section>
  );
}
