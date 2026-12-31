import * as vscode from 'vscode'
import { MateuVisualEditorProvider } from './MateuVisualEditorProvider'
import { CreateInViewModelProvider } from './CreateInViewModelProvider'
import { NewMateuFileCommand } from './NewMateuFileCommand'
import { AddRouteCommand } from './AddRouteCommand'
import { NewProjectCommand } from './NewProjectCommand'
import { ProjectSettingsCommand } from './ProjectSettingsCommand'
import { LiveRunCommand } from './LiveRunCommand'
import { FigmaImportCommand } from './FigmaImportCommand'
import { OpenWithCommands } from './OpenWithCommands'

export function activate(context: vscode.ExtensionContext) {
    context.subscriptions.push(MateuVisualEditorProvider.register(context))
    context.subscriptions.push(CreateInViewModelProvider.register())
    context.subscriptions.push(NewMateuFileCommand.register(context))
    context.subscriptions.push(AddRouteCommand.register())
    context.subscriptions.push(NewProjectCommand.register(context))
    context.subscriptions.push(ProjectSettingsCommand.register())
    context.subscriptions.push(LiveRunCommand.register())
    context.subscriptions.push(OpenWithCommands.register())
    context.subscriptions.push(FigmaImportCommand.register(context))
}

export function deactivate() {}
