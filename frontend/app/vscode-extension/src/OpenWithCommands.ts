import * as vscode from 'vscode'

/** The file of a menu's click, or of the active tab: `activeTextEditor` is undefined in a custom editor. */
function fileOf(uri?: vscode.Uri): vscode.Uri | undefined {
    if (uri) return uri
    const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input as { uri?: vscode.Uri } | undefined
    return input?.uri
}

/**
 * The two buttons of the tab's title bar: a specs file opens as text, and one click goes to the visual
 * editor and back, in the same column. "Reopen Editor With…" stays for the rest.
 */
export class OpenWithCommands {
    static register(): vscode.Disposable {
        const open = (viewType: string) => async (uri?: vscode.Uri) => {
            const file = fileOf(uri)
            if (!file) {
                vscode.window.showInformationMessage('Open a file under specs/ui first.')
                return
            }
            await vscode.commands.executeCommand('vscode.openWith', file, viewType)
        }
        return vscode.Disposable.from(
            vscode.commands.registerCommand('mateu.openVisualEditor', open('mateu.visualEditor')),
            vscode.commands.registerCommand('mateu.openAsText', open('default')),
        )
    }
}
