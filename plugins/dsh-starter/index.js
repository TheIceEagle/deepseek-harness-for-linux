import { statfs } from 'node:fs/promises';
import { defineTool } from '@deepseek-ai/dsh-tools';

export const name = 'dsh-starter';
// Harness calls apply() once these services are ready.
export const inject = ['tools'];

const gigabytes = bytes => `${(bytes / 1e9).toFixed(1)} GB`;

export function apply(ctx) {
  // The model reads the description to decide when to use the tool.
  ctx.tools.register(defineTool({
    name: 'disk_space',
    description: 'Report the free and total disk space where a folder is stored.',
    parameters: {
      folder: { type: 'string', required: true, description: 'Absolute path of the folder' },
    },
    output: {
      schema: { type: 'string' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute({ folder }) {
      const { bavail, blocks, bsize } = await statfs(folder);
      return `${gigabytes(bavail * bsize)} free of ${gigabytes(blocks * bsize)}`;
    },
  }));
}
