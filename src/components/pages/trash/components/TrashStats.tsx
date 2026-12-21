import React from 'react';
import { Sparkles } from 'lucide-react';
import { entityConfig, useTrashData } from '../hooks/useTrashData';
import { SoftDeleteEntity } from '../../../../services/SoftDeleteService';

interface TrashStatsProps {
    stats: ReturnType<typeof useTrashData>['stats'];
    filterEntity: ReturnType<typeof useTrashData>['filterEntity'];
    setFilterEntity: ReturnType<typeof useTrashData>['setFilterEntity'];
}

export const TrashStats: React.FC<TrashStatsProps> = ({
    stats,
    filterEntity,
    setFilterEntity,
}) => {
    return (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <button
                type="button"
                aria-pressed={filterEntity === 'all'}
                onClick={() => setFilterEntity('all')}
                className={`w-full text-left min-h-[44px] bg-white dark:bg-slate-800/40 backdrop-blur-sm border rounded-2xl p-4 shadow-sm cursor-pointer transition-all hover:shadow-md focus:outline-none focus:ring-2 focus:ring-brand-500 ${
                    filterEntity === 'all' ? 'ring-2 ring-brand-500 border-brand-500/50' : 'border-slate-200 dark:border-slate-700/50'
                }`}
            >
                <div className="flex items-center justify-between">
                    <div className="text-3xl font-bold text-slate-900 dark:text-white">{stats.total}</div>
                    <Sparkles className="w-5 h-5 text-brand-500" aria-hidden="true" />
                </div>
                <div className="text-xs font-medium text-slate-600 dark:text-slate-300 uppercase tracking-wider mt-1">Total Item</div>
            </button>

            {Object.entries(entityConfig).map(([key, config]) => (
                <button
                    type="button"
                    key={key}
                    aria-pressed={filterEntity === key}
                    onClick={() => setFilterEntity(filterEntity === key ? 'all' : key as SoftDeleteEntity)}
                    className={`w-full text-left min-h-[44px] bg-white dark:bg-slate-800/40 backdrop-blur-sm border rounded-2xl p-4 cursor-pointer transition-all hover:shadow-md focus:outline-none focus:ring-2 focus:ring-brand-500 ${
                        filterEntity === key ? `ring-2 ring-brand-500 ${config.borderColor}` : 'border-slate-200 dark:border-slate-700/50'
                    }`}
                >
                    <div className="flex items-center justify-between">
                        <div className={`w-8 h-8 rounded-lg ${config.bgColor} flex items-center justify-center ${config.color}`} aria-hidden="true">
                            {config.icon}
                        </div>
                        <div className="text-2xl font-bold text-slate-900 dark:text-white">
                            {stats[key as keyof typeof stats] ?? 0}
                        </div>
                    </div>
                    <div className="text-xs font-medium text-slate-600 dark:text-slate-300 uppercase tracking-wider mt-2">
                        {config.labelPlural}
                    </div>
                </button>
            ))}
        </div>
    );
};
