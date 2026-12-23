export const formatBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(2)} MB`);
/** Disk sizes the way Finder and Windows Settings round them: 356.7 GB, not 356674.19 MB. */
export const diskBytes = (n: number) => { const u = ["B", "KB", "MB", "GB", "TB"]; let i = 0; while (n >= 999.5 && i < u.length - 1) { n /= 1000; i++; } return `${i < 2 || n >= 100 ? Math.round(n) : Number(n.toFixed(1))} ${u[i]}`; };
