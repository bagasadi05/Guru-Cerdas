import React from 'react';
import type { PortalCommunication, PortalStudentInfo, TeacherInfo } from './types';

interface PortalCommunicationTabProps {
    communications: PortalCommunication[];
    student: PortalStudentInfo;
    teacher: TeacherInfo;
    children?: React.ReactNode;
}

export const PortalCommunicationTab: React.FC<PortalCommunicationTabProps> = ({
    children,
}) => {
    return <div className="space-y-4">{children ?? null}</div>;
};
