import * as vscode from 'vscode'

const uriOf = (tab?: vscode.Tab) => (tab?.input as { uri?: vscode.Uri } | undefined)?.uri

/**
 * The two buttons of the tab's title bar: a specs file opens as text, and one click goes to the visual
 * editor and back, in the same column. "Reopen Editor With…" stays for the rest.
 */
export class OpenWithCommands {
    static register(): vscode.Disposable {
        const open = (viewType: string) => async (uri?: vscode.Uri) => {
            // the menu's click says the file; the palette's does not, and `activeTextEditor` is
            // undefined in a custom editor
            const before = vscode.window.tabGroups.activeTabGroup.activeTab
            const file = uri ?? uriOf(before)
            if (!file) {
                vscode.window.showInformationMessage('Open a file under specs/ui first.')
                return
            }
            await vscode.commands.executeCommand('vscode.openWith', file, viewType)
            // the tab changes, it is not joined by another. Both show the same document, so closing one
            // with changes not saved yet loses nothing
            const after = vscode.window.tabGroups.activeTabGroup.activeTab
            if (before && after !== before && uriOf(before)?.toString() === file.toString() && uriOf(after)?.toString() === file.toString()) {
                await vscode.window.tabGroups.close(before)
            }
        }
        return vscode.Disposable.from(
            vscode.commands.registerCommand('mateu.openVisualEditor', open('mateu.visualEditor')),
            vscode.commands.registerCommand('mateu.openAsText', open('default')),
        )
    }
}
