// Copyright 2026, 123dx-svg. MIT License.
#include "UI/SmithUEHub.h"
#include "HAL/IConsoleManager.h"
#include "HAL/PlatformProcess.h"
#include "Internationalization/Regex.h"
#include "Json.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Framework/Notifications/NotificationManager.h"
#include "Widgets/Notifications/SNotificationList.h"

namespace SmithUEHub
{
    FString Dashboard(const FString& Base, bool bAllowHttp)
    {
        if (!Base.StartsWith(TEXT("https://"), ESearchCase::CaseSensitive) &&
            !(bAllowHttp && Base.StartsWith(TEXT("http://"), ESearchCase::CaseSensitive))) return {};
        FRegexPattern Pattern(TEXT("^https?://[a-zA-Z0-9.-]+(:[0-9]{1,5})?(/[a-zA-Z0-9._~-]+)*/?$"));
        FRegexMatcher Matcher(Pattern, Base);
        if (!Matcher.FindNext() || Matcher.GetMatchEnding() != Base.Len() ||
            Base.Contains(TEXT("/../")) || Base.EndsWith(TEXT("/..")) ||
            Base.Contains(TEXT("/./")) || Base.EndsWith(TEXT("/."))) return {};
        return Base + (Base.EndsWith(TEXT("/")) ? TEXT("") : TEXT("/")) +
            FString::Printf(TEXT("?engine=%d.%d"), ENGINE_MAJOR_VERSION, ENGINE_MINOR_VERSION);
    }

    static FString BoundDashboard()
    {
        // Never take a link from an untrusted checkout or a plugin port file.
#if PLATFORM_WINDOWS
        const FString Dir = FPlatformMisc::GetEnvironmentVariable(TEXT("APPDATA"));
#else
        const FString Home = FPlatformMisc::GetEnvironmentVariable(TEXT("HOME"));
        if (Home.IsEmpty()) return {};
        const FString Dir = Home / TEXT(".config");
#endif
        FString Text;
        if (Dir.IsEmpty() || !FFileHelper::LoadFileToString(Text, *(Dir / TEXT("SmithUE/hubs.json")))) return {};
        TSharedPtr<FJsonObject> Config;
        if (!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Text), Config) || !Config.IsValid()) return {};
        const TSharedPtr<FJsonObject>* Bindings = nullptr;
        const TSharedPtr<FJsonObject>* Profiles = nullptr;
        const TSharedPtr<FJsonObject>* Profile = nullptr;
        FString Project = FPaths::ConvertRelativePathToFull(FPaths::ProjectDir());
        FPaths::NormalizeDirectoryName(Project);
#if PLATFORM_WINDOWS
        Project.ToLowerInline();
#endif
        FString Alias, Base;
        int32 Version = 0;
        if (!Config->TryGetNumberField(TEXT("version"), Version) || Version != 1 ||
            !Config->TryGetObjectField(TEXT("bindings"), Bindings) ||
            !(*Bindings)->TryGetStringField(Project, Alias) ||
            !Config->TryGetObjectField(TEXT("profiles"), Profiles) ||
            !(*Profiles)->TryGetObjectField(Alias, Profile) ||
            !(*Profile)->TryGetStringField(TEXT("baseUrl"), Base)) return {};
        bool bAllowHttp = false;
        (*Profile)->TryGetBoolField(TEXT("allowHttp"), bAllowHttp);
        return Dashboard(Base, bAllowHttp);
    }

    void Open()
    {
        const FString URL = BoundDashboard();
        FString Error;
        if (URL.IsEmpty())
        {
            Error = TEXT("SmithUE Hub: bind this project with smithue-cli hub connect first.");
        }
        else
        {
            FPlatformProcess::LaunchURL(*URL, nullptr, &Error);
        }
        if (!Error.IsEmpty())
        {
            UE_LOG(LogTemp, Warning, TEXT("SmithUE Hub: %s"), *Error);
            FNotificationInfo Notice(FText::FromString(Error));
            Notice.ExpireDuration = 6.f;
            FSlateNotificationManager::Get().AddNotification(Notice);
        }
        else UE_LOG(LogTemp, Display, TEXT("SmithUE Hub: opened dashboard for UE %d.%d"), ENGINE_MAJOR_VERSION, ENGINE_MINOR_VERSION);
    }

    static FAutoConsoleCommand OpenCommand(TEXT("SmithUE.Hub.Open"),
        TEXT("Open the dashboard bound to this project."), FConsoleCommandDelegate::CreateStatic(&Open));
}
