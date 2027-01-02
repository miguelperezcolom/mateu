// The buttons a row carries in a list of a form (Java's ColumnAction / ColumnActionGroup): a member of
// the row class holding one. `new ColumnAction("move", "Move")` runs the form's `move(row)`.

export interface ColumnActionOptions {
  icon?: string;
  disabled?: boolean;
  disabledReason?: string;
  confirm?: string;
  section?: string;
  separatorBefore?: boolean;
  children?: ColumnAction[];
  count?: number;
  populated?: boolean;
}

export class ColumnAction {
  declare readonly icon?: string;
  declare readonly disabled?: boolean;
  declare readonly disabledReason?: string;
  declare readonly confirm?: string;
  declare readonly section?: string;
  declare readonly separatorBefore?: boolean;
  declare readonly children?: ColumnAction[];
  declare readonly count?: number;
  declare readonly populated?: boolean;

  constructor(
    readonly methodNameInCrud: string | null,
    readonly label: string,
    options: ColumnActionOptions = {},
  ) {
    Object.assign(this, options);
  }
}

export class ColumnActionGroup {
  constructor(readonly actions: ColumnAction[]) {}
}
