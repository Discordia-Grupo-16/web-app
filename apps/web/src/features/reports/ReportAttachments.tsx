import type { MessageAttachment } from '@discordia/api';

/**
 * The attachments of a reported message (SCRUM-48): a message can be only an image or a file, and
 * without them there is nothing to judge. An image shows small and a file as its name; both open
 * the file from Cloudinary in a new tab.
 */
export const ReportAttachments = ({ attachments }: { attachments?: MessageAttachment[] }) => {
    if (!attachments || attachments.length === 0) return null;
    return (
        <div className="flex flex-wrap gap-2 mt-1">
            {attachments.map(attachment => (
                <a
                    key={attachment.url}
                    href={attachment.url}
                    target="_blank"
                    rel="noreferrer"
                    title={attachment.filename}
                    className="block"
                >
                    {attachment.contentType.startsWith('image/') ? (
                        <img src={attachment.url} alt={attachment.filename} className="max-h-40 max-w-[16rem] rounded object-contain" />
                    ) : (
                        <span
                            className="flex items-center gap-1 px-3 py-2 rounded text-xs underline"
                            style={{ backgroundColor: '#2f3136', color: '#7289da' }}
                        >
                            📄 {attachment.filename}
                        </span>
                    )}
                </a>
            ))}
        </div>
    );
};
