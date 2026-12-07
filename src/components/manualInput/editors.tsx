/**
 * Grid edit-cell components for the Manual Input grid.
 *
 * Mirrors the positions columnFactory editors (which are module-private there):
 * a Department type-ahead that stores the name, an Account type-ahead (wrapping
 * the shared AccountAutocomplete) that stores the base_account code, and a
 * commit-on-click Select for the small enum/month dropdowns. All three chain
 * stopCellEditMode after setEditCellValue so a single pick commits straight in —
 * the grid's native singleSelect editor otherwise leaves the cell open and
 * processRowUpdate never runs. Escape (or, for the Select, closing the list
 * without a pick) cancels the edit.
 */

import { useEffect, useRef } from "react";
import {
  Combobox,
  MenuItem,
  Select,
  createFilterOptions,
} from "@/components/ui";
import { useGridApiContext } from "@/components/kgrid";
import type { GridRenderEditCellParams } from "@/components/kgrid";
import { AccountOption, DepartmentOption } from "../../shared/mappingTables/types";
import { AccountFilter } from "../../shared/positions/fields";
import type { DepartmentPickList } from "../../shared/positions/departmentPickList";
import AccountAutocomplete from "../common/AccountAutocomplete";
import type { ManualGridRow } from "./rowModel";

const filterDepartments = createFilterOptions<DepartmentOption>({
  limit: 50,
  stringify: (option) => `${option.code} ${option.name}`,
});

/**
 * Type-ahead editor for the Department (name) cell — stores the name, commits on pick.
 *
 * `picks` narrows it to what a save would actually accept. Offering a department
 * this user cannot write is offering to lose the row at publish, silently, since
 * `filterToWriteScope` withholds rather than rejects. Unavailable departments are
 * still listed, greyed, with the server's own reason underneath — removing them
 * answers a different question from the one being asked, per the module note on
 * `departmentPickList`. `picks` omitted means no restriction.
 */
export function DepartmentEditCell(
  props: GridRenderEditCellParams<ManualGridRow> & {
    options: DepartmentOption[];
    picks?: DepartmentPickList;
  }
) {
  const { id, field, value, options, picks, hasFocus } = props;
  const apiRef = useGridApiContext();
  const inputRef = useRef<HTMLInputElement>(null);

  const name = typeof value === "string" ? value : "";
  const offered = picks ? picks.selectable : options;
  const locked = picks?.locked ?? [];
  // Widest-last, so the cell never renders blank: something they may pick, then
  // something they may see but not pick, then whatever reference data knows,
  // then a name that exists only on this row.
  const current = name
    ? offered.find((option) => option.name === name) ??
      locked.find((option) => option.name === name) ??
      options.find((option) => option.name === name) ?? { code: "", name }
    : null;
  const currentIsOffered =
    current !== null && offered.some((option) => option.name === current.name);
  const selectable = [
    ...(current && !currentIsOffered ? [current] : []),
    ...offered,
    ...locked,
  ];
  const disabledNames = new Set<string>(locked.map((option) => option.name));
  // The row's own value when it is not one they may choose: shown so the cell
  // reads correctly, disabled so re-picking it is not offered as a fresh choice.
  if (current && !currentIsOffered) disabledNames.add(current.name);
  const reasonByName = new Map(locked.map((option) => [option.name, option.reason]));

  useEffect(() => {
    if (hasFocus) inputRef.current?.focus();
  }, [hasFocus]);

  return (
    <Combobox<DepartmentOption>
      options={selectable}
      value={current}
      autoFocus
      openOnFocus
      autoHighlight
      fullWidth
      filterOptions={filterDepartments}
      getOptionLabel={(option) => option.name}
      isOptionEqualToValue={(option, picked) => option.name === picked.name}
      // By name, not identity: `filterOptions` hands back new array entries.
      getOptionDisabled={(option) => disabledNames.has(option.name)}
      getOptionKey={(option) => option.code || option.name}
      renderOption={(option) => {
        const reason = reasonByName.get(option.name);
        return (
          <div className="min-w-0">
            <span className="block">{option.name}</span>
            {reason && (
              <span className="block text-[12px] text-muted">{reason}</span>
            )}
          </div>
        );
      }}
      onChange={(picked) => {
        void Promise.resolve(
          apiRef.current?.setEditCellValue({ id, field, value: picked?.name ?? "" })
        ).then(() => apiRef.current?.stopCellEditMode({ id, field }));
      }}
      onClose={(reason) => {
        if (reason !== "escape") return;
        apiRef.current?.stopCellEditMode({ id, field, ignoreModifications: true });
      }}
      minPopupWidth={360}
      inputRef={inputRef}
      variant="standard"
      placeholder="Search department…"
      className="w-full px-2"
    />
  );
}

/** Type-ahead editor for the Cost Account cell — searches by description, stores the code. */
export function AccountEditCell(
  props: GridRenderEditCellParams<ManualGridRow> & {
    options: AccountOption[];
    filter?: AccountFilter | null;
  }
) {
  const { id, field, value, options, filter, hasFocus } = props;
  const apiRef = useGridApiContext();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (hasFocus) inputRef.current?.focus();
  }, [hasFocus]);

  return (
    <AccountAutocomplete
      options={options}
      filter={filter}
      value={typeof value === "string" ? value : ""}
      inputRef={inputRef}
      autoFocus
      openOnFocus
      variant="standard"
      className="px-2"
      onChange={(code) => {
        void Promise.resolve(
          apiRef.current?.setEditCellValue({ id, field, value: code })
        ).then(() => apiRef.current?.stopCellEditMode({ id, field }));
      }}
      onClose={(reason) => {
        if (reason !== "escape") return;
        apiRef.current?.stopCellEditMode({ id, field, ignoreModifications: true });
      }}
    />
  );
}

/** Commit-on-click editor for the small enum/month dropdowns. */
export function SelectEditCell(
  props: GridRenderEditCellParams<ManualGridRow> & {
    options: Array<{ value: string | number; label: string }>;
  }
) {
  const { id, field, value, options, hasFocus } = props;
  const apiRef = useGridApiContext();
  const ref = useRef<HTMLButtonElement>(null);
  const pickedRef = useRef(false);

  useEffect(() => {
    if (hasFocus) ref.current?.focus();
  }, [hasFocus]);

  return (
    <Select<string | number>
      ref={ref}
      value={value ?? ""}
      defaultOpen
      fullWidth
      variant="standard"
      disableUnderline
      onChange={(event) => {
        pickedRef.current = true;
        void Promise.resolve(
          apiRef.current?.setEditCellValue({ id, field, value: event.target.value })
        ).then(() => apiRef.current?.stopCellEditMode({ id, field }));
      }}
      onClose={() => {
        if (pickedRef.current) return;
        apiRef.current?.stopCellEditMode({ id, field, ignoreModifications: true });
      }}
      className="w-full px-2 text-[0.8125rem]"
      inputClassName="text-[0.8125rem]"
    >
      {options.map((option) => (
        <MenuItem
          key={String(option.value)}
          value={option.value}
          className="text-[0.8125rem]"
        >
          {option.label}
        </MenuItem>
      ))}
    </Select>
  );
}
