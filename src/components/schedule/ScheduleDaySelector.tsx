import React from 'react';

interface ScheduleDaySelectorProps {
  days: string[];
  selectedDay: string;
  onSelectDay: (day: string) => void;
  getDayNumber: (dayName: string) => string | number;
}

export const ScheduleDaySelector: React.FC<ScheduleDaySelectorProps> = ({
  days,
  selectedDay,
  onSelectDay,
  getDayNumber,
}) => {
  const todayName = new Date().toLocaleDateString('id-ID', { weekday: 'long' });

  return (
    <div
      role="tablist"
      aria-label="Pilih Hari Jadwal Mengajar"
      className="flex gap-2 overflow-x-auto pb-2 snap-x snap-mandatory sm:grid sm:grid-cols-6 sm:gap-3 lg:gap-4 sm:overflow-visible sm:pb-0 scrollbar-none"
    >
      {days.map((day) => {
        const isToday = day === todayName;
        const isSelected = selectedDay === day;
        const dayNumber = getDayNumber(day);

        return (
          <button
            type="button"
            role="tab"
            aria-selected={isSelected}
            aria-label={`${day}, tanggal ${dayNumber}${isToday ? ' (Hari ini)' : ''}`}
            key={day}
            onClick={() => onSelectDay(day)}
            className={`
              relative flex flex-col items-center justify-center gap-1.5 cursor-pointer active:scale-95
              min-w-[62px] sm:min-w-0 flex-1 h-[68px] sm:h-[72px] lg:h-[80px] flex-shrink-0 snap-center rounded-2xl transition-all duration-200
              ${
                isSelected
                  ? 'bg-emerald-700 text-white shadow-lg shadow-emerald-700/30'
                  : 'text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white bg-white dark:bg-slate-800/30 border border-slate-200 dark:border-slate-700/50'
              }
            `}
          >
            <span
              className={`text-[11px] sm:text-xs font-bold uppercase tracking-widest ${isSelected ? 'text-emerald-50' : 'text-slate-600 dark:text-slate-300'}`}
            >
              {day.substring(0, 3)}
            </span>
            <span className="text-xl sm:text-2xl font-bold leading-none">{dayNumber}</span>
            {isToday && (
              <span
                className={`absolute top-2 right-2 w-2 h-2 rounded-full ${isSelected ? 'bg-white' : 'bg-green-500'}`}
                aria-hidden="true"
              />
            )}
          </button>
        );
      })}
    </div>
  );
};
