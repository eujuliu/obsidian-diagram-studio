import { normalizePath, TFile, Vault } from "obsidian";
import type { ExportSink } from "../../domain/ports";

export class VaultExportSink implements ExportSink {
  constructor(
    private vault: Vault,
    private getFile: () => TFile | null,
  ) {}

  async saveBinary(
    baseName: string,
    extension: string,
    data: ArrayBuffer,
  ): Promise<string> {
    const folder = this.getFile()?.parent;
    const prefix = folder && folder.path !== "/" ? `${folder.path}/` : "";
    let path = normalizePath(`${prefix}${baseName}.${extension}`);
    let i = 1;
    while (this.vault.getAbstractFileByPath(path)) {
      path = normalizePath(`${prefix}${baseName} ${i}.${extension}`);
      i++;
    }
    await this.vault.createBinary(path, data);
    return path;
  }
}
