enum Control { LANG_BUTTON=30, PATH_BOX, BROWSE, TERMS, KEEP, WIPE, TERMS_BOX, FIRST_LANGUAGE=100 };
static wchar_t folder[MAX_PATH];
static BOOL uninstalling, erase, reviewing, licenseOpen, returning, approved;
static HFONT normalFont, koreanFont;
static HBRUSH background;
static HWND popup, hot;
static COLORREF hoverColor;
static HBITMAP languageGlyph;

static void paintLanguage(HDC dc) {
    if (!languageGlyph) {
        HRSRC res = FindResourceW(module, MAKEINTRESOURCEW(105), RT_RCDATA);
        if (!res || SizeofResource(module, res) != 4096) return;
        const BYTE *mask = LockResource(LoadResource(module, res));
        BITMAPINFO info = { .bmiHeader = { sizeof(BITMAPINFOHEADER), 64, -64, 1, 32, BI_RGB } };
        BYTE *pixels;
        languageGlyph = CreateDIBSection(NULL, &info, DIB_RGB_COLORS, (void **)&pixels, NULL, 0);
        if (!languageGlyph) return;
        for (int i = 0; i < 4096; i++) {
            pixels[4*i] = GetBValue(ink)*mask[i]/255;
            pixels[4*i+1] = GetGValue(ink)*mask[i]/255;
            pixels[4*i+2] = GetRValue(ink)*mask[i]/255;
            pixels[4*i+3] = mask[i];
        }
    }
    HDC image = CreateCompatibleDC(dc);
    SelectObject(image, languageGlyph);
    AlphaBlend(dc, px(10), px(9), px(18), px(18), image, 0, 0, 64, 64,
        (BLENDFUNCTION){ AC_SRC_OVER, 0, 255, AC_SRC_ALPHA });
    DeleteDC(image);
}
static COLORREF danger;

static void textIn(HDC dc, RECT rect, const wchar_t *text, int weight, COLORREF color, UINT flags) {
    HFONT font = CreateFontW(-px(14), 0, 0, 0, weight, FALSE, FALSE, FALSE, DEFAULT_CHARSET,
        OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, DEFAULT_PITCH, face(text));
    HGDIOBJ old = SelectObject(dc, font);
    SetBkMode(dc, TRANSPARENT);
    SetTextColor(dc, color);
    DrawTextW(dc, text, -1, &rect, DT_NOPREFIX | DT_SINGLELINE | DT_VCENTER | flags);
    SelectObject(dc, old);
    DeleteObject(font);
}

static void tick(HDC dc, RECT rect, COLORREF color) {
    int x = rect.right-px(15), y = (rect.bottom + rect.top)/2;
    HPEN pen = CreatePen(PS_SOLID, px(2), color);
    HGDIOBJ old = SelectObject(dc, pen);
    MoveToEx(dc, x, y, NULL);
    LineTo(dc, x+px(4), y+px(4));
    LineTo(dc, x+px(13), y-px(5));
    SelectObject(dc, old);
    DeleteObject(pen);
}

static void buttonArt(DRAWITEMSTRUCT *item) {
    HDC dc = item->hDC;
    RECT rect = item->rcItem;
    int id = item->CtlID;
    BOOL pressed = item->itemState & ODS_SELECTED;
    FillRect(dc, &rect, background);
    if (id >= FIRST_LANGUAGE && id < FIRST_LANGUAGE + ARRAYSIZE(languages)) {
        const Strings *row = languages + (id - FIRST_LANGUAGE);
        if (GetFocus() == item->hwndItem || pressed) {
            HBRUSH tint = CreateSolidBrush(hoverColor);
            HRGN region = CreateRoundRectRgn(0, 0, rect.right+1, rect.bottom+1, px(24), px(24));
            FillRgn(dc, region, tint);
            DeleteObject(region);
            DeleteObject(tint);
        }
        InflateRect(&rect, -px(12), 0);
        textIn(dc, rect, row->name, copy == row ? 600 : 400, ink, DT_LEFT);
        if (copy == row) tick(dc, rect, ink);
        return;
    }
    wchar_t text[256];
    GetWindowTextW(item->hwndItem, text, 256);
    BOOL selected = (id == KEEP && !erase) || (id == WIPE && erase);
    COLORREF active = id == WIPE || (id == IDOK && reviewing) ? danger : accent;
    int width = rect.right, height = rect.bottom;
    if (id != LANG_BUTTON && (item->itemState & ODS_FOCUS)) pill(dc, 0, 0, width, height, active);
    pill(dc, px(2), px(2), width-px(4), height-px(4), paper);
    COLORREF fill = id == IDOK ? (reviewing ? danger : ink) : id == TERMS ? paper : track;
    if (id == LANG_BUTTON) fill = hot == item->hwndItem || popup || GetFocus() == item->hwndItem ? hoverColor : paper;
    if (selected) pill(dc, px(3), px(3), width-px(6), height-px(6), active);
    int pad = px(selected ? 5 : 3);
    pill(dc, pad, pad, width-2*pad, height-2*pad, selected ? paper : fill);
    if (pressed) OffsetRect(&rect, 0, px(1));
    if (id == KEEP || id == WIPE) {
        rect.left = px(21);
        textIn(dc, rect, text, selected ? 600 : 400, ink, DT_LEFT);
        if (selected) {
            rect.right -= px(21);
            tick(dc, rect, active);
        }
    } else if (id == LANG_BUTTON) {
        wchar_t code[3];
        lstrcpynW(code, copy->code, 3);
        CharUpperBuffW(code, 2);
        paintLanguage(dc);
        rect.left = px(32);
        rect.right -= px(10);
        textIn(dc, rect, code, 600, ink, DT_CENTER);
    } else textIn(dc, rect, text, 600, id == IDOK ? paper : id == TERMS ? accent : ink, DT_CENTER);
}

static void promptArt(HWND dialog, HDC dc) {
    RECT area;
    GetClientRect(dialog, &area);
    HDC layer = CreateCompatibleDC(dc);
    HBITMAP buffer = CreateCompatibleBitmap(dc, area.right, area.bottom);
    HGDIOBJ original = SelectObject(layer, buffer);
    FillRect(layer, &area, background);
    SetBkMode(layer, TRANSPARENT);
    HICON icon = LoadImageW(module, MAKEINTRESOURCEW(104), IMAGE_ICON, px(32), px(32), LR_SHARED);
    DrawIconEx(layer, px(32), px(18), icon, px(32), px(32), 0, NULL, DI_NORMAL);
    SetViewportOrgEx(layer, px(34), 0, NULL);
    label(layer, productLabel, 20, 32, 22, 700, ink, DT_LEFT);
    SetViewportOrgEx(layer, 0, 0, NULL);
    if (!licenseOpen) {
        HDC art = CreateCompatibleDC(dc);
        SelectObject(art, scenes[uninstalling ? 2 : 0]);
        AlphaBlend(layer, px(104), px(47), px(372), px(109), art, 0, 0, 1160, 340,
            (BLENDFUNCTION){ AC_SRC_OVER, 0, 255, AC_SRC_ALPHA });
        DeleteDC(art);
        label(layer, reviewing ? copy->confirmErase : uninstalling ? copy->remove : copy->installTitle,
            160, 59, 24, 700, reviewing ? danger : ink, DT_CENTER);
        if (uninstalling) {
            label(layer, erase ? copy->wipeText : copy->removeText, reviewing ? 248 : 335,
                reviewing ? 130 : 94, 15, 400, muted, DT_CENTER);
        } else {
            label(layer, copy->destination, 212, 26, 15, 600, ink, DT_LEFT);
            HBRUSH line = CreateSolidBrush(GetFocus() == GetDlgItem(dialog, PATH_BOX) ? accent : track);
            RECT border = {px(38),px(242),px(393),px(283)};
            FrameRect(layer, &border, line);
            DeleteObject(line);
            if (returning) label(layer, copy->resume, 292, 42, 14, 600, accent, DT_LEFT);
            label(layer, copy->licenseText, returning ? 333 : 312, 72, 15, 400, muted, DT_CENTER);
        }
    }
    BitBlt(dc, 0, 0, area.right, area.bottom, layer, 0, 0, SRCCOPY);
    SelectObject(layer, original);
    DeleteObject(buffer);
    DeleteDC(layer);
}

static HWND button(HWND dialog, int id, int x, int y, int width, int height) {
    return CreateWindowExW(0, L"BUTTON", NULL, WS_CHILD | WS_VISIBLE | WS_TABSTOP | BS_OWNERDRAW,
        px(x), px(y), px(width), px(height), dialog, (HMENU)(INT_PTR)id, module, NULL);
}

static void refresh(HWND dialog) {
    SetWindowTextW(dialog, reviewing ? copy->confirmErase : uninstalling ? copy->remove : copy->installTitle);
    wchar_t lang[96];
    StringCchPrintfW(lang, 96, L"%ls · %ls", copy->language, copy->name);
    SetDlgItemTextW(dialog, LANG_BUTTON, lang);
    SetDlgItemTextW(dialog, IDCANCEL, copy->cancel);
    SetDlgItemTextW(dialog, IDOK, reviewing ? copy->eraseAction : uninstalling ? copy->uninstall : copy->begin);
    if (uninstalling) {
        SetDlgItemTextW(dialog, KEEP, copy->keep);
        SetDlgItemTextW(dialog, WIPE, copy->wipe);
        ShowWindow(GetDlgItem(dialog, KEEP), reviewing ? SW_HIDE : SW_SHOW);
        ShowWindow(GetDlgItem(dialog, WIPE), reviewing ? SW_HIDE : SW_SHOW);
    } else {
        SetDlgItemTextW(dialog, BROWSE, copy->browse);
        wchar_t license[3000];
        StringCchPrintfW(license, 3000, L"%ls\r\n\r\n%ls\r\n\r\n%ls", copy->licenseHeading, copy->licenseText, licenseText);
        SendDlgItemMessageW(dialog, TERMS_BOX, WM_SETFONT, (WPARAM)(copy->id == 1042 ? koreanFont : normalFont), FALSE);
        SetDlgItemTextW(dialog, TERMS_BOX, copy == languages ? licenseText : license);
        SetDlgItemTextW(dialog, TERMS, licenseOpen ? L"OK" : copy->terms);
        ShowWindow(GetDlgItem(dialog, TERMS_BOX), licenseOpen ? SW_SHOW : SW_HIDE);
        ShowWindow(GetDlgItem(dialog, PATH_BOX), licenseOpen ? SW_HIDE : SW_SHOW);
        ShowWindow(GetDlgItem(dialog, BROWSE), licenseOpen ? SW_HIDE : SW_SHOW);
        ShowWindow(GetDlgItem(dialog, IDOK), licenseOpen ? SW_HIDE : SW_SHOW);
        ShowWindow(GetDlgItem(dialog, IDCANCEL), licenseOpen ? SW_HIDE : SW_SHOW);
    }
    RedrawWindow(dialog, NULL, NULL, RDW_INVALIDATE | RDW_ALLCHILDREN);
}

static void pickFolder(HWND dialog) {
    IFileDialog *picker = NULL;
    if (FAILED(CoCreateInstance(&CLSID_FileOpenDialog, NULL, CLSCTX_INPROC_SERVER, &IID_IFileDialog, (void **)&picker))) return;
    IFileDialog_SetOptions(picker, FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_DONTADDTORECENT | FOS_PATHMUSTEXIST);
    IFileDialog_SetTitle(picker, copy->destination);
    if (SUCCEEDED(IFileDialog_Show(picker, dialog))) {
        IShellItem *selection;
        if (SUCCEEDED(IFileDialog_GetResult(picker, &selection))) {
            PWSTR path;
            if (SUCCEEDED(IShellItem_GetDisplayName(selection, SIGDN_FILESYSPATH, &path))) {
                SetDlgItemTextW(dialog, PATH_BOX, path);
                CoTaskMemFree(path);
            }
            IShellItem_Release(selection);
        }
    }
    IFileDialog_Release(picker);
}

static LRESULT CALLBACK hover(HWND child, UINT msg, WPARAM w, LPARAM l, UINT_PTR id, DWORD_PTR data) {
    if (msg == WM_NCDESTROY) {
        RemoveWindowSubclass(child, hover, id);
        if (hot == child) hot = NULL;
    } else if (msg == WM_MOUSEMOVE && hot != child) {
        TRACKMOUSEEVENT trackLeave = {sizeof(trackLeave), TME_LEAVE, child, 0};
        TrackMouseEvent(&trackLeave);
        hot = child;
        InvalidateRect(child, NULL, FALSE);
        if (id >= FIRST_LANGUAGE) SetFocus(child);
    } else if (msg == WM_MOUSELEAVE && hot == child) {
        hot = NULL;
        InvalidateRect(child, NULL, FALSE);
    } else if (msg == WM_SETCURSOR) {
        SetCursor(LoadCursorW(NULL, IDC_HAND));
        return TRUE;
    } else if (msg == WM_GETDLGCODE && id >= FIRST_LANGUAGE) return DLGC_WANTALLKEYS;
    else if (msg == WM_KEYDOWN && id >= FIRST_LANGUAGE) {
        int count = ARRAYSIZE(languages);
        int index = id-FIRST_LANGUAGE;
        if (w == VK_ESCAPE || w == VK_TAB) SendMessageW(GetParent(child), WM_CLOSE, 0, 0);
        else if (w == VK_RETURN || w == VK_SPACE) SendMessageW(GetParent(child), WM_COMMAND, id, 0);
        else {
            if (w == VK_UP) index = (index+count-1)%count;
            if (w == VK_DOWN) index = (index+1)%count;
            if (w == VK_HOME) index = 0;
            if (w == VK_END) index = count-1;
            SetFocus(GetDlgItem(GetParent(child), FIRST_LANGUAGE+index));
        }
        return 0;
    }
    return DefSubclassProc(child, msg, w, l);
}

static LRESULT CALLBACK listWindow(HWND list, UINT msg, WPARAM w, LPARAM l) {
    switch (msg) {
    case WM_ERASEBKGND: return 1;
    case WM_PAINT: {
        PAINTSTRUCT paint;
        RECT rect;
        GetClientRect(list, &rect);
        HDC dc = BeginPaint(list, &paint);
        FillRect(dc, &rect, background);
        HRGN outline = CreateRoundRectRgn(0, 0, rect.right+1, rect.bottom+1, px(32), px(32));
        HBRUSH edge = CreateSolidBrush(track);
        FrameRgn(dc, outline, edge, px(1), px(1));
        DeleteObject(edge);
        DeleteObject(outline);
        EndPaint(list, &paint);
        return 0;
    }
    case WM_DRAWITEM:
        buttonArt((DRAWITEMSTRUCT *)l);
        return TRUE;
    case WM_ACTIVATE:
        if (LOWORD(w) == WA_INACTIVE) PostMessageW(list, WM_CLOSE, 0, 0);
        break;
    case WM_COMMAND:
        if (LOWORD(w) < FIRST_LANGUAGE || LOWORD(w) >= FIRST_LANGUAGE + ARRAYSIZE(languages)) break;
        copy = &languages[LOWORD(w)-FIRST_LANGUAGE];
        refresh(GetWindow(list, GW_OWNER));
        DestroyWindow(list);
        return 0;
    case WM_DESTROY: {
        HWND owner = GetWindow(list, GW_OWNER);
        popup = NULL;
        if (GetActiveWindow() == list) SetActiveWindow(owner);
        InvalidateRect(GetDlgItem(owner, LANG_BUTTON), NULL, FALSE);
        break;
    }
    }
    return DefWindowProcW(list, msg, w, l);
}

static void languageMenu(HWND dialog) {
    if (popup) { DestroyWindow(popup); return; }
    WNDCLASSW cls = { .style = CS_DROPSHADOW, .lpfnWndProc = listWindow, .hInstance = module,
        .hCursor = LoadCursorW(NULL, IDC_ARROW), .lpszClassName = L"OverdotLanguages" };
    RegisterClassW(&cls);
    RECT bounds;
    GetWindowRect(GetDlgItem(dialog, LANG_BUTTON), &bounds);
    int width = px(180), height = px(14 + 40*ARRAYSIZE(languages));
    popup = CreateWindowExW(WS_EX_TOOLWINDOW, cls.lpszClassName, copy->language, WS_POPUP | WS_CLIPCHILDREN,
        bounds.right-width, bounds.bottom+px(6), width, height, dialog, NULL, module, NULL);
    if (!popup) return;
    SetWindowRgn(popup, CreateRoundRectRgn(0, 0, width+1, height+1, px(32), px(32)), FALSE);
    for (int i = 0; i < ARRAYSIZE(languages); i++) {
        HWND row = button(popup, FIRST_LANGUAGE+i, 7, 7+40*i, 166, 40);
        SetWindowTextW(row, languages[i].name);
        SetWindowSubclass(row, hover, FIRST_LANGUAGE+i, 0);
    }
    ShowWindow(popup, SW_SHOW);
    SetFocus(GetDlgItem(popup, FIRST_LANGUAGE+(copy-languages)));
    InvalidateRect(GetDlgItem(dialog, LANG_BUTTON), NULL, FALSE);
}

static void beginDialog(HWND dialog) {
    RECT rect = {0, 0, px(580), px(516)}, work;
    AdjustWindowRectExForDpi(&rect, GetWindowLongW(dialog, GWL_STYLE), FALSE, GetWindowLongW(dialog, GWL_EXSTYLE), dpi);
    SystemParametersInfoW(SPI_GETWORKAREA, 0, &work, 0);
    int w = rect.right-rect.left, h = rect.bottom-rect.top;
    if (h > work.bottom-work.top || w > work.right-work.left) {
        dpi = min(dpi, min((work.bottom-work.top-48)*96/516, (work.right-work.left-20)*96/580));
        rect = (RECT){0,0,px(580),px(516)};
        AdjustWindowRectExForDpi(&rect, GetWindowLongW(dialog, GWL_STYLE), FALSE, GetWindowLongW(dialog, GWL_EXSTYLE), dpi);
        w = rect.right-rect.left;
        h = rect.bottom-rect.top;
    }
    SetWindowPos(dialog, NULL, (work.left+work.right-w)/2, (work.top+work.bottom-h)/2, w, h, SWP_NOZORDER);
    normalFont = CreateFontW(-px(15), 0, 0, 0, 400, FALSE, FALSE, FALSE, DEFAULT_CHARSET,
        OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, DEFAULT_PITCH, L"Segoe UI");
    koreanFont = CreateFontW(-px(15), 0, 0, 0, 400, FALSE, FALSE, FALSE, DEFAULT_CHARSET,
        OUT_DEFAULT_PRECIS, CLIP_DEFAULT_PRECIS, CLEARTYPE_QUALITY, DEFAULT_PITCH, face(L"한국어"));
    SetWindowSubclass(button(dialog, LANG_BUTTON, 478, 15, 67, 36), hover, LANG_BUTTON, 0);
    if (uninstalling) {
        button(dialog, KEEP, 36, 211, 508, 52);
        button(dialog, WIPE, 36, 267, 508, 52);
    } else {
        HWND edit = CreateWindowExW(0, L"EDIT", folder, WS_CHILD | WS_VISIBLE | WS_TABSTOP | ES_AUTOHSCROLL,
            px(49), px(252), px(333), px(24), dialog, (HMENU)PATH_BOX, module, NULL);
        SendMessageW(edit, WM_SETFONT, (WPARAM)normalFont, TRUE);
        SendMessageW(edit, EM_SETLIMITTEXT, MAX_PATH-1, 0);
        button(dialog, BROWSE, 397, 238, 148, 49);
        button(dialog, TERMS, 123, 399, 334, 39);
        HWND terms = CreateWindowExW(0, L"EDIT", licenseText, WS_CHILD | WS_TABSTOP | WS_VSCROLL | ES_MULTILINE |
            ES_READONLY | ES_AUTOVSCROLL, px(38), px(70), px(504), px(318), dialog, (HMENU)TERMS_BOX, module, NULL);
        SendMessageW(terms, WM_SETFONT, (WPARAM)normalFont, TRUE);
    }
    button(dialog, IDCANCEL, 37, 441, 210, 54);
    button(dialog, IDOK, 249, 441, 296, 54);
    refresh(dialog);
    SetFocus(GetDlgItem(dialog, uninstalling ? IDCANCEL : IDOK));
}

static INT_PTR CALLBACK welcome(HWND dialog, UINT msg, WPARAM w, LPARAM l) {
    switch (msg) {
    case WM_INITDIALOG:
        windowIcons(dialog);
        beginDialog(dialog);
        return FALSE;
    case WM_CLOSE:
        EndDialog(dialog, IDCANCEL);
        return TRUE;
    case WM_ERASEBKGND:
        return TRUE;
    case WM_PAINT: {
        PAINTSTRUCT paint;
        HDC dc = BeginPaint(dialog, &paint);
        promptArt(dialog, dc);
        EndPaint(dialog, &paint);
        return TRUE;
    }
    case WM_DRAWITEM:
        buttonArt((DRAWITEMSTRUCT *)l);
        return TRUE;
    case WM_CTLCOLOREDIT:
    case WM_CTLCOLORSTATIC:
        SetTextColor((HDC)w, ink);
        SetBkColor((HDC)w, paper);
        return (INT_PTR)background;
    case WM_COMMAND:
        switch (LOWORD(w)) {
        case LANG_BUTTON: languageMenu(dialog); break;
        case BROWSE: pickFolder(dialog); break;
        case TERMS:
            licenseOpen = !licenseOpen;
            refresh(dialog);
            SetFocus(GetDlgItem(dialog, licenseOpen ? TERMS_BOX : TERMS));
            break;
        case PATH_BOX:
            if (HIWORD(w) == EN_SETFOCUS || HIWORD(w) == EN_KILLFOCUS) InvalidateRect(dialog, NULL, FALSE);
            break;
        case KEEP:
        case WIPE:
            erase = LOWORD(w) == WIPE;
            refresh(dialog);
            break;
        case IDOK:
            if (licenseOpen) break;
            if (uninstalling && erase && !reviewing) {
                reviewing = TRUE;
                refresh(dialog);
                SetFocus(GetDlgItem(dialog, IDCANCEL));
                break;
            }
            if (!uninstalling && (GetWindowTextLengthW(GetDlgItem(dialog, PATH_BOX)) >= MAX_PATH ||
                !GetDlgItemTextW(dialog, PATH_BOX, folder, MAX_PATH) || !validFolder(folder))) {
                MessageBoxW(dialog, copy->badPath, copy->destination, MB_ICONWARNING | MB_OK);
                SetFocus(GetDlgItem(dialog, PATH_BOX));
                break;
            }
            EndDialog(dialog, IDOK);
            break;
        case IDCANCEL:
            if (licenseOpen || reviewing) {
                licenseOpen = reviewing = erase = FALSE;
                refresh(dialog);
                SetFocus(GetDlgItem(dialog, IDCANCEL));
            } else EndDialog(dialog, IDCANCEL);
            break;
        default: return FALSE;
        }
        return TRUE;
    }
    return FALSE;
}

typedef struct Stack { struct Stack *next; wchar_t text[1]; } Stack;
static void push(Stack **stack, int limit, const wchar_t *text) {
    Stack *item = GlobalAlloc(GPTR, sizeof(Stack) + limit*sizeof(wchar_t));
    if (!item) return;
    item->next = *stack;
    lstrcpynW(item->text, text, limit);
    *stack = item;
}

static void prompt(HWND parent, int limit, Stack **stack, BOOL removing) {
    uninstalling = removing;
    if (!removing && *stack) {
        Stack *item = *stack;
        lstrcpynW(folder, item->text, MAX_PATH);
        *stack = item->next;
        GlobalFree(item);
    }
    palette(parent);
    danger = RGB(201, 49, 65);
    HIGHCONTRASTW contrast = { .cbSize = sizeof(HIGHCONTRASTW) };
    SystemParametersInfoW(SPI_GETHIGHCONTRAST, sizeof(contrast), &contrast, 0);
    if (contrast.dwFlags & HCF_HIGHCONTRASTON) {
        ink = muted = GetSysColor(COLOR_WINDOWTEXT);
        paper = GetSysColor(COLOR_WINDOW);
        track = GetSysColor(COLOR_BTNFACE);
        danger = accent = GetSysColor(COLOR_HIGHLIGHT);
    }
    hoverColor = GetRValue(paper) > 128 ? RGB(244,244,245) : RGB(46,46,49);
    if (contrast.dwFlags & HCF_HIGHCONTRASTON) hoverColor = track;
    background = CreateSolidBrush(paper);
    returning = hasProfile();
    HRESULT com = CoInitializeEx(NULL, COINIT_APARTMENTTHREADED);
    struct { DLGTEMPLATE layout; WORD menu, cls, title; } spec = {
        { WS_POPUP | WS_CAPTION | WS_SYSMENU | WS_CLIPCHILDREN | DS_MODALFRAME, 0, 0, 0, 0, 320, 280 }, 0, 0, 0 };
    INT_PTR result = DialogBoxIndirectParamW(module, &spec.layout, parent, welcome, 0);
    if (SUCCEEDED(com)) CoUninitialize();
    DeleteObject(background);
    DeleteObject(normalFont);
    DeleteObject(koreanFont);
    if (result != IDOK) { push(stack, limit, L"cancel"); return; }
    approved = removing && reviewing && erase;
    wchar_t language[12];
    StringCchPrintfW(language, 12, L"%d", copy->id);
    if (!removing) {
        push(stack, limit, folder);
        push(stack, limit, copy->code);
    }
    push(stack, limit, language);
    push(stack, limit, L"ok");
}

__declspec(dllexport) void Welcome(HWND parent, int limit, wchar_t *variables, Stack **stack) {
    prompt(parent, limit, stack, FALSE);
}

__declspec(dllexport) void Confirm(HWND parent, int limit, wchar_t *variables, Stack **stack) {
    prompt(parent, limit, stack, TRUE);
}

__declspec(dllexport) void ClearProfile(HWND parent, int limit, wchar_t *variables, Stack **stack) {
    if (!*stack) { push(stack, limit, L"failed"); return; }
    Stack *item = *stack;
    *stack = item->next;
    HANDLE app = CreateFileW(item->text, GENERIC_WRITE, 0, NULL, OPEN_EXISTING, FILE_FLAG_OPEN_REPARSE_POINT, NULL);
    BOOL busy = app == INVALID_HANDLE_VALUE && GetLastError() != ERROR_FILE_NOT_FOUND;
    if (app != INVALID_HANDLE_VALUE) CloseHandle(app);
    GlobalFree(item);
    if (busy) {
        MessageBoxW(parent, copy->CloseFirst, copy->remove, MB_OK | MB_ICONSTOP);
        push(stack, limit, L"failed");
    } else if (approved && !eraseProfile()) {
        MessageBoxW(parent, copy->eraseFailed, copy->remove, MB_OK | MB_ICONSTOP);
        push(stack, limit, L"failed");
    } else push(stack, limit, L"ok");
}
