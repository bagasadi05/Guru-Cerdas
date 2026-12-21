import React, { useRef } from 'react';
import { TaskRow, TaskStatus } from '../types';
import { statusConfig, statusOrder } from '../utils';
import { TaskCard } from './TaskCard';

export interface TasksMobileTabsProps {
    mobileActiveTab: TaskStatus;
    onSelectTab: (status: TaskStatus) => void;
    tasksByStatus: Record<TaskStatus, TaskRow[]>;
    onEdit: (task: TaskRow) => void;
    onDelete: (id: string) => void;
    onStatusChange: (id: string, newStatus: TaskStatus) => void;
    onAddTask: (status: TaskStatus) => void;
    updatingTaskId: string | null;
    updatingTaskIds?: Set<string>;
    hideEmptyState?: boolean;
}

export const TasksMobileTabs: React.FC<TasksMobileTabsProps> = ({
    mobileActiveTab,
    onSelectTab,
    tasksByStatus,
    onEdit,
    onDelete,
    onStatusChange,
    onAddTask,
    updatingTaskId,
    updatingTaskIds,
    hideEmptyState = false,
}) => {
    const tabRefs = useRef<Partial<Record<TaskStatus, HTMLButtonElement | null>>>({});

    const handleTabKeyDown = (e: React.KeyboardEvent, currentIndex: number) => {
        let nextIndex: number | null = null;
        if (e.key === 'ArrowRight') {
            nextIndex = (currentIndex + 1) % statusOrder.length;
        } else if (e.key === 'ArrowLeft') {
            nextIndex = (currentIndex - 1 + statusOrder.length) % statusOrder.length;
        } else if (e.key === 'Home') {
            nextIndex = 0;
        } else if (e.key === 'End') {
            nextIndex = statusOrder.length - 1;
        }

        if (nextIndex !== null) {
            e.preventDefault();
            const nextStatus = statusOrder[nextIndex];
            onSelectTab(nextStatus);
            tabRefs.current[nextStatus]?.focus();
        }
    };

    return (
        <div className="lg:hidden">
            <div
                role="tablist"
                aria-label="Status tugas"
                className="flex rounded-xl bg-slate-200/50 dark:bg-slate-800/50 p-1 mb-4"
            >
                {statusOrder.map((statusKey, index) => {
                    const config = statusConfig[statusKey];
                    const count = tasksByStatus[statusKey].length;
                    const isActive = mobileActiveTab === statusKey;
                    return (
                        <button
                            ref={(el) => {
                                tabRefs.current[statusKey] = el;
                            }}
                            type="button"
                            role="tab"
                            id={`mobile-task-tab-${statusKey}`}
                            tabIndex={isActive ? 0 : -1}
                            aria-selected={isActive}
                            aria-controls={`mobile-task-panel-${statusKey}`}
                            key={statusKey}
                            onClick={() => onSelectTab(statusKey)}
                            onKeyDown={(e) => handleTabKeyDown(e, index)}
                            className={`flex-1 min-h-[44px] flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-lg text-sm font-medium transition-all cursor-pointer active:scale-95 duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                                isActive
                                    ? `${config.bgColor} ${config.color} shadow-sm border ${
                                          statusKey === 'todo'
                                              ? 'border-slate-200'
                                              : statusKey === 'in_progress'
                                              ? 'border-blue-200'
                                              : 'border-emerald-200'
                                      } dark:border-slate-600`
                                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                            }`}
                        >
                            <span className="flex items-center justify-center">
                                {React.cloneElement(config.icon as React.ReactElement, { className: 'w-5 h-5 sm:w-4 sm:h-4' })}
                            </span>
                            <span className={`text-xxs sm:text-xs leading-none text-center ${isActive ? 'font-bold' : ''}`}>
                                {config.title}
                            </span>
                            <span className={`text-xxs mt-0.5 ${isActive ? config.color : 'text-slate-600 dark:text-slate-400'}`}>
                                {count} tugas
                            </span>
                        </button>
                    );
                })}
            </div>

            {/* Mobile Task List */}
            <div
                role="tabpanel"
                id={`mobile-task-panel-${mobileActiveTab}`}
                aria-labelledby={`mobile-task-tab-${mobileActiveTab}`}
                className="space-y-3"
            >
                {tasksByStatus[mobileActiveTab].length === 0 ? (
                    hideEmptyState ? null : (
                        <div className="text-center py-12 bg-slate-100/50 dark:bg-slate-800/30 rounded-2xl border border-dashed border-slate-300/50 dark:border-slate-700/50">
                            <div className={`w-12 h-12 mx-auto rounded-xl ${statusConfig[mobileActiveTab].bgColor} flex items-center justify-center ${statusConfig[mobileActiveTab].color} mb-3`}>
                                {statusConfig[mobileActiveTab].icon}
                            </div>
                            <p className="text-slate-600 dark:text-slate-400 mb-3">Tidak ada tugas {statusConfig[mobileActiveTab].title}</p>
                            <button
                                type="button"
                                onClick={() => onAddTask(mobileActiveTab)}
                                className="inline-flex items-center justify-center min-h-[44px] px-4 py-2 rounded-xl text-sm text-brand-600 dark:text-brand-400 hover:text-brand-700 dark:hover:text-brand-300 hover:bg-brand-50 dark:hover:bg-brand-950/30 font-medium cursor-pointer active:scale-95 duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                            >
                                + Tambah tugas
                            </button>
                        </div>
                    )
                ) : (
                    tasksByStatus[mobileActiveTab].map((task) => (
                        <TaskCard
                            key={task.id}
                            task={task}
                            onEdit={onEdit}
                            onDelete={onDelete}
                            onStatusChange={onStatusChange}
                            isUpdating={updatingTaskIds ? updatingTaskIds.has(task.id) : updatingTaskId === task.id}
                            isDraggable={false}
                        />
                    ))
                )}
            </div>
        </div>
    );
};
