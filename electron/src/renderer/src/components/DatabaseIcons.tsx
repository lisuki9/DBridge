/**
 * Custom Database Icons
 * Beautiful SVG icons for different database types
 */
import React from 'react';
import Icon from '@ant-design/icons';
import type { CustomIconComponentProps } from '@ant-design/icons/lib/components/Icon';

// MySQL Icon
const MySQLSvg = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" width="1em" height="1em">
    <ellipse cx="12" cy="5" rx="8" ry="3"/>
    <path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5"/>
    <path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3"/>
    <path d="M4 8.5c0 1.66 3.58 3 8 3s8-1.34 8-3"/>
  </svg>
);

// PostgreSQL Icon
const PostgreSQLSvg = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" width="1em" height="1em">
    <ellipse cx="12" cy="5" rx="8" ry="3"/>
    <path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5"/>
    <path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3"/>
    <circle cx="12" cy="14" r="2"/>
  </svg>
);

// MariaDB Icon
const MariaDBSvg = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" width="1em" height="1em">
    <ellipse cx="12" cy="5" rx="8" ry="3"/>
    <path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5"/>
    <path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3"/>
    <path d="M8 14h8"/>
  </svg>
);

// SQLite Icon
const SQLiteSvg = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" width="1em" height="1em">
    <path d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V8l-6-6zm4 18H6V4h7v5h5v11z"/>
    <path d="M8 12h8v2H8zm0 4h5v2H8z"/>
  </svg>
);

// MongoDB Icon
const MongoDBSvg = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" width="1em" height="1em">
    <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z"/>
  </svg>
);

// Generic Database Icon
const GenericDatabaseSvg = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" width="1em" height="1em">
    <ellipse cx="12" cy="5" rx="8" ry="3"/>
    <path d="M4 5v14c0 1.66 3.58 3 8 3s8-1.34 8-3V5"/>
    <path d="M4 12c0 1.66 3.58 3 8 3s8-1.34 8-3"/>
    <path d="M4 8.5c0 1.66 3.58 3 8 3s8-1.34 8-3"/>
    <path d="M4 15.5c0 1.66 3.58 3 8 3s8-1.34 8-3"/>
  </svg>
);

// Export Icon Components
export const MySQLIcon = (props: Partial<CustomIconComponentProps>) => (
  <Icon component={MySQLSvg} {...props} />
);

export const PostgreSQLIcon = (props: Partial<CustomIconComponentProps>) => (
  <Icon component={PostgreSQLSvg} {...props} />
);

export const MariaDBIcon = (props: Partial<CustomIconComponentProps>) => (
  <Icon component={MariaDBSvg} {...props} />
);

export const SQLiteIcon = (props: Partial<CustomIconComponentProps>) => (
  <Icon component={SQLiteSvg} {...props} />
);

export const MongoDBIcon = (props: Partial<CustomIconComponentProps>) => (
  <Icon component={MongoDBSvg} {...props} />
);

export const GenericDatabaseIcon = (props: Partial<CustomIconComponentProps>) => (
  <Icon component={GenericDatabaseSvg} {...props} />
);

// Database type to icon mapping
export type DatabaseType = 'mysql' | 'postgresql' | 'sqlite' | 'mongodb' | 'mariadb';

export function getDatabaseIcon(type?: DatabaseType | string): React.ReactNode {
  switch (type) {
    case 'mysql':
      return <MySQLIcon />;
    case 'postgresql':
      return <PostgreSQLIcon />;
    case 'mariadb':
      return <MariaDBIcon />;
    case 'sqlite':
      return <SQLiteIcon />;
    case 'mongodb':
      return <MongoDBIcon />;
    default:
      return <GenericDatabaseIcon />;
  }
}

// Database type colors for tags (Ant Design preset colors)
export function getDatabaseColor(type?: DatabaseType | string): string {
  switch (type) {
    case 'mysql':
      return 'blue';
    case 'postgresql':
      return 'purple';
    case 'mariadb':
      return 'cyan';
    case 'sqlite':
      return 'orange';
    case 'mongodb':
      return 'green';
    default:
      return 'default';
  }
}
