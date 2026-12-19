#include <shlobj.h>
#include <shlwapi.h>
#include <strsafe.h>

static wchar_t profile[MAX_PATH];

static BOOL profilePath(void) {
    wchar_t local[MAX_PATH], env[MAX_PATH];
    DWORD size = GetEnvironmentVariableW(L"LOCALAPPDATA", env, MAX_PATH);
    if (!size || size >= MAX_PATH || SHGetFolderPathW(NULL, CSIDL_LOCAL_APPDATA, NULL, 0, local) != S_OK ||
        lstrcmpiW(local, env) || PathIsUNCW(local)) return FALSE;
    return PathCombineW(profile, local, L"overdot-community-desktop") != NULL;
}

static BOOL hasProfile(void) {
    wchar_t marker[MAX_PATH];
    if (!profilePath()) return FALSE;
    const wchar_t *markers[] = {L"connection-owner", L"connection-mode", L"personal\\store\\profile.json", L"personal\\auth-secret"};
    for (int i = 0; i < 4; i++) {
        if (PathCombineW(marker, profile, markers[i]) && PathFileExistsW(marker)) return TRUE;
    }
    return FALSE;
}

static BOOL visitDirectory(const wchar_t *directory, BOOL erase, unsigned depth) {
    if (depth > 64) return FALSE;
    HANDLE lock = CreateFileW(directory, FILE_READ_ATTRIBUTES, FILE_SHARE_READ | FILE_SHARE_WRITE, NULL,
        OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS | FILE_FLAG_OPEN_REPARSE_POINT, NULL);
    if (lock == INVALID_HANDLE_VALUE) return FALSE;
    BY_HANDLE_FILE_INFORMATION info;
    BOOL ok = GetFileInformationByHandle(lock, &info) && (info.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) &&
        !(info.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT);
    wchar_t path[1024];
    WIN32_FIND_DATAW entry;
    HANDLE list = INVALID_HANDLE_VALUE;
    if (ok && SUCCEEDED(StringCchPrintfW(path, 1024, L"%ls\\*", directory))) {
        list = FindFirstFileW(path, &entry);
        ok = list != INVALID_HANDLE_VALUE || GetLastError() == ERROR_FILE_NOT_FOUND;
    } else ok = FALSE;
    if (list != INVALID_HANDLE_VALUE) {
        do {
            if (!wcscmp(entry.cFileName, L".") || !wcscmp(entry.cFileName, L"..")) continue;
            if (entry.dwFileAttributes & FILE_ATTRIBUTE_REPARSE_POINT || !lstrcmpiW(entry.cFileName, L"postmaster.pid") ||
                FAILED(StringCchPrintfW(path, 1024, L"%ls\\%ls", directory, entry.cFileName))) {
                ok = FALSE;
                break;
            }
            if (entry.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) ok = visitDirectory(path, erase, depth+1);
            else if (!depth && !lstrcmpiW(entry.cFileName, L"connection-owner") && erase) continue;
            else if (erase) ok = DeleteFileW(path);
            else {
                HANDLE test = CreateFileW(path, DELETE, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, NULL,
                    OPEN_EXISTING, FILE_FLAG_OPEN_REPARSE_POINT, NULL);
                ok = test != INVALID_HANDLE_VALUE && !(entry.dwFileAttributes & FILE_ATTRIBUTE_READONLY);
                if (test != INVALID_HANDLE_VALUE) CloseHandle(test);
            }
            if (!ok) break;
        } while (FindNextFileW(list, &entry));
        if (ok && GetLastError() != ERROR_NO_MORE_FILES) ok = FALSE;
        FindClose(list);
    }
    if (ok && erase && !depth) {
        ok = SUCCEEDED(StringCchPrintfW(path, 1024, L"%ls\\connection-owner", directory)) &&
            (DeleteFileW(path) || GetLastError() == ERROR_FILE_NOT_FOUND);
    }
    CloseHandle(lock);
    return ok && (!erase || RemoveDirectoryW(directory));
}

static BOOL eraseProfile(void) {
    wchar_t path[MAX_PATH+8];
    if (!profilePath()) return FALSE;
    if (GetFileAttributesW(profile) == INVALID_FILE_ATTRIBUTES) return GetLastError() == ERROR_FILE_NOT_FOUND;
    if (!hasProfile() || FAILED(StringCchPrintfW(path, MAX_PATH+8, L"\\\\?\\%ls", profile))) return FALSE;
    return visitDirectory(path, FALSE, 0) && visitDirectory(path, TRUE, 0);
}

static BOOL validFolder(wchar_t *folder) {
    wchar_t canonical[MAX_PATH], file[MAX_PATH], base[MAX_PATH];
    PathRemoveBackslashW(folder);
    if (wcslen(folder) < 4 || wcslen(folder) > 110 || folder[1] != ':' || folder[2] != '\\' ||
        wcspbrk(folder+2, L"<>:\"/|?*") || !PathCanonicalizeW(canonical, folder) || lstrcmpiW(canonical, folder) ||
        !profilePath() || PathIsPrefixW(profile, folder) || PathIsPrefixW(folder, profile)) return FALSE;
    wchar_t drive[] = { folder[0], L':', L'\\', 0 };
    if (GetDriveTypeW(drive) != DRIVE_FIXED) return FALSE;
    wcscpy(base, folder);
    do {
        DWORD flags = GetFileAttributesW(base);
        if (flags != INVALID_FILE_ATTRIBUTES && (flags & FILE_ATTRIBUTE_REPARSE_POINT)) return FALSE;
        if (flags == INVALID_FILE_ATTRIBUTES && GetLastError() != ERROR_PATH_NOT_FOUND && GetLastError() != ERROR_FILE_NOT_FOUND) return FALSE;
        if (PathIsRootW(base)) break;
    } while (PathRemoveFileSpecW(base));
    if (PathFileExistsW(folder) && !PathIsDirectoryEmptyW(folder)) {
        if (!PathCombineW(file, folder, L"Overdot.exe") || !PathFileExistsW(file) ||
            !PathCombineW(file, folder, L"Uninstall.exe") || !PathFileExistsW(file) ||
            !PathCombineW(file, folder, L"resources\\runtime\\NOTICE.md") || !PathFileExistsW(file)) return FALSE;
    }
    int result = SHCreateDirectoryExW(NULL, folder, NULL);
    if (result != ERROR_SUCCESS && result != ERROR_ALREADY_EXISTS && result != ERROR_FILE_EXISTS) return FALSE;
    if (!GetTempFileNameW(folder, L"ovd", 0, file)) return FALSE;
    return DeleteFileW(file);
}
